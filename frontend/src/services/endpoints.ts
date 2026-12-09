import { api } from './api';
import type {
  Assignment,
  AuthResponse,
  Category,
  CompletionStatus,
  DiscoveryJob,
  JobCreateRequest,
  JobDetails,
  JobOccurrence,
  JobSummary,
  OccurrenceDetails,
  NotificationItem,
  RoleSwitchResponse,
  UserProfile,
} from '../types/api';

function queryString(values: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const result = query.toString();
  return result ? `?${result}` : '';
}

function idPath(id: string): string {
  return encodeURIComponent(id);
}

export const authApi = {
  login: (body: { identifier: string; password: string }) =>
    api.request<AuthResponse>('/auth/login', { method: 'POST', body, auth: false }),
  register: (body: Record<string, unknown>) =>
    api.request<{ message: string; emailVerificationRequired: boolean }>(
      '/auth/register',
      { method: 'POST', body, auth: false },
    ),
  verifyEmail: (token: string) =>
    api.request<{ message: string }>('/auth/verify-email', {
      method: 'POST', body: { token }, auth: false,
    }),
  resendVerification: (email: string) =>
    api.request<{ message: string }>('/auth/resend-verification', {
      method: 'POST', body: { email }, auth: false,
    }),
  requestPasswordReset: (email: string) =>
    api.request<{ message: string }>('/auth/forgot-password', {
      method: 'POST', body: { email }, auth: false,
    }),
  resetPassword: (body: { token: string; password: string }) =>
    api.request<{ message: string }>('/auth/reset-password', {
      method: 'POST', body, auth: false,
    }),
  switchRole: (activeRole: RoleSwitchResponse['activeRole']) =>
    api.request<RoleSwitchResponse>('/auth/switch-role', {
      method: 'POST', body: { activeRole },
    }),
  me: () => api.request<{ user: UserProfile }>('/users/me'),
  updateProfile: (body: {
    fullName?: string;
    email?: string;
    mobileNumber?: string;
    placeName?: string | null;
  }) => api.request<{ user: UserProfile; emailVerificationRequired?: boolean }>(
    '/users/me',
    { method: 'PATCH', body },
  ),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api.request<{ message: string }>('/users/me/password', { method: 'POST', body }),
  logout: (refreshToken: string) =>
    api.request<{ message: string }>('/auth/logout', {
      method: 'POST',
      body: { refreshToken },
      retryOnUnauthorized: false,
    }),
};

export const jobsApi = {
  categories: async () => (await api.request<{ categories: Category[] }>('/categories')).categories,
  create: (body: JobCreateRequest) =>
    api.request<{ jobId: string; status: JobSummary['status'] }>('/jobs', {
      method: 'POST', body,
    }),
  posted: (page = 1, limit = 100) =>
    api.request<{ jobs: JobSummary[]; page: number; limit: number; total: number }>(
      `/jobs/my-posted${queryString({ page, limit })}`,
    ),
  postedDetails: (id: string) =>
    api.request<JobDetails>(`/jobs/${idPath(id)}`),
  details: (id: string) =>
    api.request<JobDetails>(`/jobs/${idPath(id)}/details`),
  history: (id: string) =>
    api.request<{ events: Array<{ id: string; eventType: string; createdAt: string; details: unknown }> }>(
      `/jobs/${idPath(id)}/history`,
    ),
  update: (id: string, body: {
    title?: string;
    description?: string;
    address?: string;
    areaName?: string | null;
    status?: 'PUBLISHED' | 'PAUSED';
  }) => api.request<{ jobId: string; status: JobSummary['status'] }>(
    `/jobs/${idPath(id)}`,
    { method: 'PATCH', body },
  ),
  cancel: (id: string) =>
    api.request<{ jobId: string; status: JobSummary['status'] }>(
      `/jobs/${idPath(id)}/cancel`,
      { method: 'POST' },
    ),
  occurrences: (id: string) =>
    api.request<{ occurrences: JobOccurrence[]; page: number; limit: number; total: number }>(
      `/jobs/${idPath(id)}/occurrences`,
    ),
  occurrenceDetails: (jobId: string, occurrenceId: string) =>
    api.request<OccurrenceDetails>(
      `/jobs/${idPath(jobId)}/occurrences/${idPath(occurrenceId)}`,
    ),
  available: (filters: {
    radiusKm: 5 | 10 | 20 | 30;
    categoryId?: string;
    date?: string;
    page: number;
    limit: number;
  }) => api.request<{ jobs: DiscoveryJob[]; page: number; limit: number; hasMore: boolean }>(
    `/jobs/available${queryString(filters)}`,
  ),
  accepted: (page = 1, limit = 50) =>
    api.request<{ assignments: Assignment[]; page: number; limit: number; total: number }>(
      `/jobs/my-accepted${queryString({ page, limit })}`,
    ),
  accept: (jobId: string, occurrenceId: string) =>
    api.request<{
      assignmentId: string;
      jobId: string;
      occurrenceId: string;
      status: string;
      acceptedEmployees: number;
      availablePositions: number;
    }>(`/jobs/${idPath(jobId)}/occurrences/${idPath(occurrenceId)}/accept`, {
      method: 'POST',
    }),
  withdraw: (jobId: string, occurrenceId: string, reason?: string) =>
    api.request<{ jobId: string; occurrenceId: string; status: string }>(
      `/jobs/${idPath(jobId)}/occurrences/${idPath(occurrenceId)}/withdraw`,
      { method: 'POST', body: reason ? { reason } : {} },
    ),
  completion: (jobId: string, occurrenceId: string) =>
    api.request<CompletionStatus>(
      `/jobs/${idPath(jobId)}/occurrences/${idPath(occurrenceId)}/completion-status`,
    ),
  confirmCompletion: (jobId: string, occurrenceId: string) =>
    api.request<{
      jobId: string;
      occurrenceId: string;
      confirmed: boolean;
      occurrenceCompleted: boolean;
      jobStatus: JobSummary['status'];
    }>(`/jobs/${idPath(jobId)}/occurrences/${idPath(occurrenceId)}/confirm-completion`, {
      method: 'POST',
    }),
  setAvailability: (availabilityStatus: 'available' | 'unavailable') =>
    api.request<{ availabilityStatus: 'available' | 'unavailable' }>(
      '/users/me/availability',
      { method: 'PATCH', body: { availabilityStatus } },
    ),
};

export const notificationsApi = {
  list: (page = 1, limit = 50) =>
    api.request<{
      notifications: NotificationItem[];
      page: number;
      limit: number;
      total: number;
    }>(`/notifications${queryString({ page, limit })}`),
  unreadCount: () => api.request<{ unreadCount: number }>('/notifications/unread-count'),
  markRead: (id: string) =>
    api.request<{ id: string; readAt: string }>(
      `/notifications/${idPath(id)}/read`,
      { method: 'PATCH' },
    ),
  markAllRead: () =>
    api.request<{ updated: number }>('/notifications/read-all', { method: 'PATCH' }),
};
