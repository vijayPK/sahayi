import '../core/errors/api_exception.dart';
import '../core/models/api_models.dart';
import '../core/network/api_client.dart';

class SahayiRepository {
  const SahayiRepository(this._api);

  final ApiClient _api;

  Future<Map<String, dynamic>> register(Map<String, dynamic> body) =>
      _api.request(
        '/auth/register',
        method: 'POST',
        data: body,
        authenticated: false,
      );

  Future<Map<String, dynamic>> verifyEmail(String token) => _api.request(
    '/auth/verify-email',
    method: 'POST',
    data: {'token': token},
    authenticated: false,
  );

  Future<Map<String, dynamic>> resendVerification(String email) => _api.request(
    '/auth/resend-verification',
    method: 'POST',
    data: {'email': email},
    authenticated: false,
  );

  Future<Map<String, dynamic>> forgotPassword(String email) => _api.request(
    '/auth/forgot-password',
    method: 'POST',
    data: {'email': email},
    authenticated: false,
  );

  Future<Map<String, dynamic>> resetPassword(String token, String password) =>
      _api.request(
        '/auth/reset-password',
        method: 'POST',
        data: {'token': token, 'password': password},
        authenticated: false,
      );

  Future<(SessionTokens, UserProfile)> login(
    String identifier,
    String password,
  ) async {
    final body = await _api.request(
      '/auth/login',
      method: 'POST',
      data: {'identifier': identifier, 'password': password},
      authenticated: false,
    );
    return (
      SessionTokens.fromJson(body),
      UserProfile.fromJson(jsonMap(body['user'], label: 'Profile')),
    );
  }

  Future<UserProfile> profile() async {
    final body = await _api.request('/users/me');
    return UserProfile.fromJson(jsonMap(body['user'], label: 'Profile'));
  }

  Future<(UserProfile, bool)> updateProfile(Map<String, dynamic> data) async {
    final body = await _api.request('/users/me', method: 'PATCH', data: data);
    return (
      UserProfile.fromJson(jsonMap(body['user'], label: 'Profile')),
      body['emailVerificationRequired'] == true,
    );
  }

  Future<Map<String, dynamic>> changePassword(
    String currentPassword,
    String newPassword,
  ) => _api.request(
    '/users/me/password',
    method: 'POST',
    data: {'currentPassword': currentPassword, 'newPassword': newPassword},
  );

  Future<UserProfile> switchRole(String role) async {
    final body = await _api.request(
      '/auth/switch-role',
      method: 'POST',
      data: {'activeRole': role},
    );
    await _api.replaceAccessToken(requiredString(body, 'accessToken'));
    return profile();
  }

  Future<void> logout(String? refreshToken) async {
    if (refreshToken == null) return;
    await _api.request(
      '/auth/logout',
      method: 'POST',
      data: {'refreshToken': refreshToken},
      retryAfterRefresh: false,
    );
  }

  Future<void> logoutAll() async {
    await _api.request('/auth/logout-all', method: 'POST');
  }

  Future<List<Category>> categories() async {
    final body = await _api.request('/categories', authenticated: false);
    return _list(body['categories']).map(Category.fromJson).toList();
  }

  Future<(List<JobSummary>, int, int)> postedJobs({
    int page = 1,
    int limit = 20,
  }) async {
    final body = await _api.request(
      '/jobs/my-posted',
      queryParameters: {'page': page, 'limit': limit},
    );
    return (
      _list(body['jobs']).map(JobSummary.fromJson).toList(),
      _int(body['total']),
      _int(body['limit']),
    );
  }

  Future<JobDetails> posterJob(String jobId) async {
    final body = await _api.request('/jobs/$jobId');
    return JobDetails.fromJson(jsonMap(body['job']));
  }

  Future<JobDetails> jobDetails(String jobId) async {
    final body = await _api.request('/jobs/$jobId/details');
    return JobDetails.fromJson(jsonMap(body['job']));
  }

  Future<Map<String, dynamic>> createJob(Map<String, dynamic> data) =>
      _api.request('/jobs', method: 'POST', data: data);

  Future<Map<String, dynamic>> updateJob(
    String jobId,
    Map<String, dynamic> data,
  ) => _api.request('/jobs/$jobId', method: 'PATCH', data: data);

  Future<Map<String, dynamic>> cancelJob(String jobId) =>
      _api.request('/jobs/$jobId/cancel', method: 'POST');

  Future<List<Map<String, dynamic>>> jobHistory(String jobId) async {
    final body = await _api.request('/jobs/$jobId/history');
    return _list(body['events']);
  }

  Future<DiscoveryPage> availableJobs({
    required int radiusKm,
    required int page,
    String? categoryId,
    String? date,
  }) async {
    final body = await _api.request(
      '/jobs/available',
      queryParameters: {
        'radiusKm': radiusKm,
        'page': page,
        'limit': 10,
        if (categoryId != null && categoryId.isNotEmpty)
          'categoryId': categoryId,
        if (date != null && date.isNotEmpty) 'date': date,
      },
    );
    return DiscoveryPage(
      jobs: _list(body['jobs']).map(DiscoveryJob.fromJson).toList(),
      hasMore: body['hasMore'] == true,
    );
  }

  Future<(List<Assignment>, int)> acceptedJobs({int page = 1}) async {
    final body = await _api.request(
      '/jobs/my-accepted',
      queryParameters: {'page': page, 'limit': 50},
    );
    return (
      _list(body['assignments']).map(Assignment.fromJson).toList(),
      _int(body['total']),
    );
  }

  Future<Map<String, dynamic>> acceptOccurrence(
    String jobId,
    String occurrenceId,
  ) => _api.request(
    '/jobs/$jobId/occurrences/$occurrenceId/accept',
    method: 'POST',
  );

  Future<Map<String, dynamic>> withdrawOccurrence(
    String jobId,
    String occurrenceId, {
    String? reason,
  }) => _api.request(
    '/jobs/$jobId/occurrences/$occurrenceId/withdraw',
    method: 'POST',
    data: {'reason': reason},
  );

  Future<Map<String, dynamic>> setAvailability(String status) => _api.request(
    '/users/me/availability',
    method: 'PATCH',
    data: {'availabilityStatus': status},
  );

  Future<CompletionStatus> completionStatus(
    String jobId,
    String occurrenceId,
  ) async => CompletionStatus.fromJson(
    await _api.request(
      '/jobs/$jobId/occurrences/$occurrenceId/completion-status',
    ),
  );

  Future<Map<String, dynamic>> confirmCompletion(
    String jobId,
    String occurrenceId,
  ) => _api.request(
    '/jobs/$jobId/occurrences/$occurrenceId/confirm-completion',
    method: 'POST',
  );

  Future<(List<NotificationItem>, int)> notifications({int page = 1}) async {
    final body = await _api.request(
      '/notifications',
      queryParameters: {'page': page, 'limit': 20},
    );
    return (
      _list(body['notifications']).map(NotificationItem.fromJson).toList(),
      _int(body['total']),
    );
  }

  Future<int> unreadCount() async =>
      _int((await _api.request('/notifications/unread-count'))['unreadCount']);

  Future<void> markRead(String id) async {
    await _api.request('/notifications/$id/read', method: 'PATCH');
  }

  Future<void> markAllRead() async {
    await _api.request('/notifications/read-all', method: 'PATCH');
  }

  Future<Map<String, dynamic>> registerDevice({
    required String deviceToken,
    required String appVersion,
  }) => _api.request(
    '/devices/register',
    method: 'POST',
    data: {
      'deviceToken': deviceToken,
      'platform': 'ANDROID',
      'appVersion': appVersion,
      'description': 'Sahayi Android',
    },
  );

  Future<void> deactivateDevice(String deviceId) async {
    await _api.request('/devices/$deviceId', method: 'DELETE');
  }
}

List<Map<String, dynamic>> _list(Object? value) {
  if (value is! List) throw const FormatException('Response list was invalid');
  return value.map((item) => jsonMap(item)).toList();
}

int _int(Object? value) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  throw const FormatException('Response integer was invalid');
}
