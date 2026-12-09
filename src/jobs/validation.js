import { badRequest } from '../auth/errors.js';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function text(value, label, maxLength, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${label} is required`);
    return null;
  }
  if (typeof value !== 'string') throw badRequest(`${label} must be text`);
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > maxLength) {
    throw badRequest(`${label} must be between 1 and ${maxLength} characters`);
  }
  return normalized || null;
}

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest(`${label} must be an object`);
  }
  return value;
}

function parseDate(value, label) {
  if (typeof value !== 'string' || !datePattern.test(value)) {
    throw badRequest(`${label} must use YYYY-MM-DD format`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw badRequest(`${label} is not a valid calendar date`);
  }
  return value;
}

function parseTime(value, label) {
  if (typeof value !== 'string' || !timePattern.test(value)) {
    throw badRequest(`${label} must use 24-hour HH:mm format`);
  }
  return value;
}

function parseCoordinates(location) {
  if (!location || typeof location !== 'object' || Array.isArray(location)) {
    throw badRequest('A job location is required');
  }
  const { latitude, longitude } = location;
  if (typeof latitude !== 'number' || typeof longitude !== 'number'
      || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90
      || longitude < -180 || longitude > 180) {
    throw badRequest('Location must contain valid latitude and longitude coordinates');
  }
  return { latitude, longitude };
}

function parseRecurrence(value, jobType) {
  if (jobType === 'one_time') {
    if (value !== undefined) throw badRequest('One-time jobs cannot include recurrence settings');
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('Recurring jobs require recurrence settings');
  }

  const expectedFrequency = jobType === 'daily' ? 'daily' : null;
  const frequency = value.frequency;
  if (!['daily', 'weekly', 'monthly'].includes(frequency)
      || (expectedFrequency && frequency !== expectedFrequency)
      || (!expectedFrequency && frequency === 'daily')) {
    throw badRequest('Recurrence frequency must match the selected job type');
  }
  const intervalCount = value.intervalCount ?? 1;
  if (!Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > 30) {
    throw badRequest('Recurrence intervalCount must be between 1 and 30');
  }
  const startsOn = parseDate(value.startsOn, 'recurrence.startsOn');
  const endsOn = value.endsOn === undefined || value.endsOn === null
    ? null
    : parseDate(value.endsOn, 'recurrence.endsOn');
  if (endsOn && endsOn < startsOn) {
    throw badRequest('recurrence.endsOn must not be before recurrence.startsOn');
  }
  const startTime = parseTime(value.startTime, 'recurrence.startTime');
  const endTime = parseTime(value.endTime, 'recurrence.endTime');
  if (endTime <= startTime) {
    throw badRequest('recurrence.endTime must be after recurrence.startTime');
  }
  const timeZone = text(value.timeZone, 'recurrence.timeZone', 80, { required: true });
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone }).format(new Date());
  } catch {
    throw badRequest('recurrence.timeZone must be a valid IANA timezone');
  }

  let daysOfWeek = [];
  if (frequency === 'weekly') {
    if (!Array.isArray(value.daysOfWeek)
        || value.daysOfWeek.length === 0
        || value.daysOfWeek.length > 7
        || value.daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
        || new Set(value.daysOfWeek).size !== value.daysOfWeek.length) {
      throw badRequest('Weekly recurrence requires unique daysOfWeek values from 0 to 6');
    }
    daysOfWeek = [...value.daysOfWeek].sort((a, b) => a - b);
  } else if (value.daysOfWeek !== undefined
      && (!Array.isArray(value.daysOfWeek) || value.daysOfWeek.length !== 0)) {
    throw badRequest('daysOfWeek is only valid for weekly recurrence');
  }

  return {
    frequency,
    intervalCount,
    startsOn,
    endsOn,
    startTime,
    endTime,
    timeZone,
    daysOfWeek
  };
}

export function validateCreateJob(body = {}, { maxEmployees = 100 } = {}) {
  object(body, 'Job request');
  const allowed = new Set([
    'title', 'categoryId', 'description', 'requiredEmployees', 'location',
    'address', 'areaName', 'jobType', 'startAt', 'endAt', 'recurrence'
  ]);
  if (Object.keys(body).some((key) => !allowed.has(key))) {
    throw badRequest('Job request contains unsupported fields');
  }
  const jobType = body.jobType;
  if (!['one_time', 'daily', 'periodic'].includes(jobType)) {
    throw badRequest('jobType must be one_time, daily, or periodic');
  }
  const requiredEmployees = body.requiredEmployees;
  if (!Number.isInteger(requiredEmployees) || requiredEmployees < 1
      || requiredEmployees > maxEmployees) {
    throw badRequest(`requiredEmployees must be between 1 and ${maxEmployees}`);
  }
  const categoryId = body.categoryId;
  if (typeof categoryId !== 'string' || !slugPattern.test(categoryId)) {
    throw badRequest('categoryId must be a valid active category slug');
  }

  let oneTime = null;
  if (jobType === 'one_time') {
    const isoWithZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
    if (typeof body.startAt !== 'string' || !isoWithZone.test(body.startAt)
        || typeof body.endAt !== 'string' || !isoWithZone.test(body.endAt)) {
      throw badRequest('startAt and endAt must be ISO timestamps with an explicit timezone');
    }
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())
        || startAt <= new Date() || endAt <= startAt) {
      throw badRequest('Job times must be valid, future, and end after they start');
    }
    oneTime = { startAt, endAt };
  } else if (body.startAt !== undefined || body.endAt !== undefined) {
    throw badRequest('Recurring jobs use recurrence.startsOn and local times instead of startAt/endAt');
  }

  const address = text(body.address, 'address', 500, { required: true });
  const areaName = text(body.areaName, 'areaName', 160);
  if (areaName && areaName.toLowerCase() === address.toLowerCase()) {
    throw badRequest('areaName must be a general area, not the exact street address');
  }
  return {
    title: text(body.title, 'title', 120, { required: true }),
    categorySlug: categoryId,
    description: text(body.description, 'description', 10000, { required: true }),
    requiredEmployees,
    location: parseCoordinates(body.location),
    address,
    areaName,
    jobType,
    oneTime,
    recurrence: parseRecurrence(body.recurrence, jobType)
  };
}

export function validateJobPatch(body = {}) {
  object(body, 'Job update');
  const allowed = new Set(['title', 'description', 'address', 'areaName', 'status']);
  if (Object.keys(body).length === 0
      || Object.keys(body).some((key) => !allowed.has(key))) {
    throw badRequest('Job update contains no editable fields or unsupported fields');
  }
  const update = {};
  if ('title' in body) update.title = text(body.title, 'title', 120, { required: true });
  if ('description' in body) {
    update.description = text(body.description, 'description', 10000, { required: true });
  }
  if ('address' in body) update.address = text(body.address, 'address', 500, { required: true });
  if ('areaName' in body) update.areaName = text(body.areaName, 'areaName', 160);
  if ('status' in body) {
    if (!['PUBLISHED', 'PAUSED'].includes(body.status)) {
      throw badRequest('status may only be PUBLISHED or PAUSED');
    }
    update.status = body.status.toLowerCase();
  }
  return update;
}

export function validateJobId(value, label = 'jobId') {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    throw badRequest(`${label} must be a UUID`);
  }
  return value;
}

export function validatePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1
      || !Number.isSafeInteger(limit) || limit < 1 || limit > maxLimit) {
    throw badRequest(`page must be positive and limit must be between 1 and ${maxLimit}`);
  }
  return { page, limit, offset: (page - 1) * limit };
}

export function validateDiscoveryQuery(query = {}) {
  const pagination = validatePagination(query);
  const radiusKm = query.radiusKm === undefined ? 5 : Number(query.radiusKm);
  if (![5, 10, 20, 30].includes(radiusKm)) {
    throw badRequest('radiusKm must be 5, 10, 20, or 30');
  }
  const categoryId = query.categoryId === undefined ? null : query.categoryId;
  if (categoryId !== null
      && (typeof categoryId !== 'string' || !slugPattern.test(categoryId))) {
    throw badRequest('categoryId must be a valid category slug');
  }
  const date = query.date === undefined ? null : parseDate(query.date, 'date');
  return { ...pagination, radiusKm, categoryId, date };
}

export function validateWithdrawalReason(value) {
  if (value === undefined || value === null) return null;
  return text(value, 'reason', 500);
}

export function validateJobOccurrenceId(value) {
  return validateJobId(value, 'occurrenceId');
}

export function validateAssignmentId(value) {
  return validateJobId(value, 'assignmentId');
}
