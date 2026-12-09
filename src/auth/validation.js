import { badRequest } from './errors.js';

const publicRoleMap = new Map([
  ['JOB_POSTER', 'job_poster'],
  ['EMPLOYEE', 'employee']
]);

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw badRequest('A valid email address is required');
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw badRequest('A valid email address is required');
  }
  return email;
}

export function normalizeMobile(value) {
  if (typeof value !== 'string') {
    throw badRequest('A valid mobile number in international format is required');
  }
  let digits = value.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (!/^\+?[1-9]\d{7,14}$/.test(digits)) {
    throw badRequest('A valid mobile number in international format is required');
  }
  return digits.startsWith('+') ? digits : `+${digits}`;
}

export function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value, 'utf8') > 72) {
    throw badRequest('Password must be at least 12 characters and no more than 72 UTF-8 bytes');
  }
  return value;
}

function boundedText(value, label, maxLength, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${label} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw badRequest(`${label} must be text`);
  const text = value.trim();
  if ((required && !text) || text.length > maxLength) {
    throw badRequest(`${label} must be between 1 and ${maxLength} characters`);
  }
  return text || undefined;
}

function validateRoles(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2) {
    throw badRequest('Select one or more supported account roles');
  }
  const roleNames = value.map((role) => publicRoleMap.get(role));
  if (roleNames.some((role) => !role) || new Set(roleNames).size !== roleNames.length) {
    throw badRequest('Only JOB_POSTER and EMPLOYEE roles are available for registration');
  }
  return roleNames;
}

function validateCategorySlugs(value, required) {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.length > 20 || (required && value.length === 0)) {
    throw badRequest('Choose between 1 and 20 employee categories');
  }
  const slugs = value.map((slug) => {
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw badRequest('Employee categories must be valid category slugs');
    }
    return slug;
  });
  if (new Set(slugs).size !== slugs.length) {
    throw badRequest('Employee categories must not contain duplicates');
  }
  return slugs;
}

function validateLocation(value, required) {
  if (value === undefined && !required) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('A location is required for employee accounts');
  }
  const { latitude, longitude } = value;
  if (typeof latitude !== 'number' || typeof longitude !== 'number'
      || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90
      || longitude < -180 || longitude > 180) {
    throw badRequest('Location must contain valid latitude and longitude coordinates');
  }
  return { latitude, longitude };
}

export function validateRegistration(body = {}) {
  const roles = validateRoles(body.roles);
  const employee = roles.includes('employee');
  const activeRole = body.activeRole === undefined
    ? roles[0]
    : publicRoleMap.get(body.activeRole);
  if (!activeRole || !roles.includes(activeRole)) {
    throw badRequest('The active role must be one of the selected account roles');
  }
  return {
    fullName: boundedText(body.fullName, 'Full name', 120, { required: true }),
    email: normalizeEmail(body.email),
    mobileNumber: normalizeMobile(body.mobileNumber),
    password: validatePassword(body.password),
    roles,
    activeRole,
    placeName: boundedText(body.placeName, 'Place name', 160),
    location: validateLocation(body.location, employee),
    categorySlugs: validateCategorySlugs(body.categorySlugs, employee)
  };
}

export function validateLogin(body = {}) {
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
  if (!identifier || identifier.length > 254) {
    throw badRequest('Email or mobile number is required');
  }
  const isEmail = identifier.includes('@');
  return {
    email: isEmail ? normalizeEmail(identifier) : null,
    mobileDigits: isEmail ? null : normalizeMobile(identifier).replace(/\D/g, ''),
    password: validatePassword(body.password)
  };
}

export function validateProfileUpdate(body = {}) {
  const allowed = new Set(['fullName', 'email', 'mobileNumber', 'placeName']);
  if (Object.keys(body).some((key) => !allowed.has(key))) {
    throw badRequest('Profile update contains unsupported fields');
  }
  const update = {};
  if ('fullName' in body) {
    update.fullName = boundedText(body.fullName, 'Full name', 120, { required: true });
  }
  if ('email' in body) update.email = normalizeEmail(body.email);
  if ('mobileNumber' in body) update.mobileNumber = normalizeMobile(body.mobileNumber);
  if ('placeName' in body) update.placeName = boundedText(body.placeName, 'Place name', 160) ?? null;
  if (Object.keys(update).length === 0) throw badRequest('At least one profile field is required');
  return update;
}

export function toPublicRoles(dbRoles) {
  return dbRoles.map((role) => role.toUpperCase());
}

export function toDatabaseRole(publicRole) {
  return publicRoleMap.get(publicRole) || null;
}
