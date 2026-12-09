export type AccountRole = 'JOB_POSTER' | 'EMPLOYEE';
export type JobStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'CANCELLED' | 'COMPLETED';
export type OccurrenceStatus = 'OPEN' | 'FILLED' | 'CANCELLED' | 'COMPLETED';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  active: boolean;
  placeName: string | null;
  profileImagePath: string | null;
  activeRole: AccountRole | null;
  roles: AccountRole[];
  employeeCategories: string[];
  availabilityStatus: 'available' | 'unavailable' | null;
  location: { latitude: number; longitude: number } | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserProfile;
}

export interface RoleSwitchResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  activeRole: AccountRole;
}

export interface Category {
  id: string;
  name: string;
}

export interface JobOccurrence {
  id: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: OccurrenceStatus;
  requiredEmployees: number;
  acceptedEmployees?: number;
  availablePositions: number;
}

export interface OccurrenceDetails extends JobOccurrence {
  job: {
    id: string;
    title: string;
    description: string;
    category: Category;
    areaName: string | null;
    jobType: 'one_time' | 'daily' | 'periodic';
  };
  address?: string;
  posterContact?: AcceptedEmployee;
}

export interface JobSummary {
  id: string;
  title: string;
  category: Category;
  jobType: 'one_time' | 'daily' | 'periodic';
  status: JobStatus;
  requiredEmployees: number;
  createdAt: string;
}

export interface AcceptedEmployee {
  fullName: string;
  email: string;
  mobileNumber: string;
}

export interface JobDetails extends JobSummary {
  description: string;
  areaName: string | null;
  address?: string;
  location?: { latitude: number; longitude: number };
  updatedAt?: string;
  occurrences: JobOccurrence[];
  acceptedEmployees?: AcceptedEmployee[];
  posterContact?: AcceptedEmployee;
}

export interface DiscoveryJob {
  id: string;
  occurrenceId: string;
  title: string;
  description: string;
  category: Category;
  areaName: string | null;
  distanceKm: number;
  scheduledStart: string;
  scheduledEnd: string;
  durationMinutes: number;
  requiredEmployees: number;
  acceptedEmployees: number;
  availablePositions: number;
  jobType: 'one_time' | 'daily' | 'periodic';
  timeZone: string;
}

export interface Assignment {
  assignmentId: string;
  status: 'ACCEPTED' | 'COMPLETED';
  acceptedAt: string;
  occurrence: JobOccurrence & {
    completion?: {
      posterConfirmed: boolean;
      employeeConfirmations: number;
      completed: boolean;
    };
  };
  job: {
    id: string;
    title: string;
    description: string;
    category: Category;
    address: string;
    areaName: string | null;
    jobType: 'one_time' | 'daily' | 'periodic';
    status: JobStatus;
  };
  withdrawal: {
    eligible: boolean;
    withdrawnAt: string | null;
    reason: string | null;
  };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  referenceType: string | null;
  referenceId: string | null;
  occurrenceId: string | null;
  readAt: string | null;
  pushStatus: 'pending' | 'sent' | 'failed' | 'not_applicable';
  createdAt: string;
}

export interface PageResult<T> {
  page: number;
  limit: number;
  total: number;
  [key: string]: T[] | number;
}

export interface CompletionStatus {
  jobId: string;
  occurrenceId: string;
  jobStatus: JobStatus;
  occurrenceStatus: OccurrenceStatus;
  posterConfirmed: boolean;
  assignedEmployees: number;
  confirmedEmployees: number;
  completed: boolean;
}

export interface JobCreateRequest {
  title: string;
  categoryId: string;
  description: string;
  requiredEmployees: number;
  location: { latitude: number; longitude: number };
  address: string;
  areaName?: string;
  jobType: 'one_time' | 'daily' | 'periodic';
  startAt?: string;
  endAt?: string;
  recurrence?: {
    frequency: 'daily' | 'weekly' | 'monthly';
    intervalCount: number;
    startsOn: string;
    endsOn?: string | null;
    startTime: string;
    endTime: string;
    timeZone: string;
    daysOfWeek?: number[];
  };
}
