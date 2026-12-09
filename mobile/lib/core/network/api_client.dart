import 'dart:async';

import 'package:dio/dio.dart';

import '../config/app_config.dart';
import '../errors/api_exception.dart';
import '../models/api_models.dart';
import '../storage/session_store.dart';

class ApiClient {
  ApiClient({
    required SessionStore sessionStore,
    required Future<void> Function() onSessionExpired,
    String baseUrl = AppConfig.apiBaseUrl,
    Dio? dio,
    Dio Function(BaseOptions options)? refreshDioFactory,
  }) : _sessionStore = sessionStore,
       _onSessionExpired = onSessionExpired,
       _refreshDioFactory = refreshDioFactory ?? ((options) => Dio(options)),
       _dio =
           dio ??
           Dio(
             BaseOptions(
               baseUrl: baseUrl.endsWith('/') ? baseUrl : '$baseUrl/',
               connectTimeout: const Duration(seconds: 15),
               receiveTimeout: const Duration(seconds: 25),
               sendTimeout: const Duration(seconds: 25),
               headers: const {'Accept': 'application/json'},
             ),
           ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          if (options.extra['skipAuth'] != true) {
            final session = await _sessionStore.read();
            if (session != null) {
              options.headers['Authorization'] =
                  'Bearer ${session.accessToken}';
            }
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final options = error.requestOptions;
          if (error.response?.statusCode != 401 ||
              options.extra['skipAuth'] == true ||
              options.extra['skipRefresh'] == true ||
              options.extra['retried'] == true) {
            handler.next(error);
            return;
          }
          try {
            await _refreshSession();
            final session = await _sessionStore.read();
            if (session == null) {
              throw const ApiException(
                message: 'Your session has expired. Sign in again.',
              );
            }
            options
              ..extra['retried'] = true
              ..headers['Authorization'] = 'Bearer ${session.accessToken}';
            handler.resolve(await _dio.fetch<Object?>(options));
          } catch (refreshError) {
            await _sessionStore.clear();
            await _onSessionExpired();
            handler.reject(
              refreshError is DioException
                  ? refreshError
                  : DioException(
                      requestOptions: options,
                      error: refreshError,
                      type: DioExceptionType.unknown,
                    ),
            );
          }
        },
      ),
    );
  }

  final Dio _dio;
  final SessionStore _sessionStore;
  final Future<void> Function() _onSessionExpired;
  final Dio Function(BaseOptions options) _refreshDioFactory;
  Future<void>? _refreshFuture;

  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    Object? data,
    Map<String, dynamic>? queryParameters,
    bool authenticated = true,
    bool retryAfterRefresh = true,
  }) async {
    try {
      final response = await _dio.request<Object?>(
        path.startsWith('/') ? path.substring(1) : path,
        data: data,
        queryParameters: queryParameters,
        options: Options(
          method: method,
          extra: {
            'skipAuth': !authenticated,
            'skipRefresh': !retryAfterRefresh,
          },
        ),
      );
      if (response.data == null) return <String, dynamic>{};
      return jsonMap(response.data);
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    } on FormatException {
      rethrow;
    }
  }

  Future<void> replaceAccessToken(String accessToken) async {
    final current = await _sessionStore.read();
    if (current == null) {
      throw const ApiException(
        message: 'Your session has expired. Sign in again.',
      );
    }
    await _sessionStore.write(
      SessionTokens(
        accessToken: accessToken,
        refreshToken: current.refreshToken,
      ),
    );
  }

  Future<void> _refreshSession() {
    final existing = _refreshFuture;
    if (existing != null) return existing;
    late final Future<void> refresh;
    refresh = _performRefresh().whenComplete(() {
      if (identical(_refreshFuture, refresh)) _refreshFuture = null;
    });
    _refreshFuture = refresh;
    return refresh;
  }

  Future<void> _performRefresh() async {
    final previous = await _sessionStore.read();
    if (previous == null) {
      throw const ApiException(
        message: 'Your session has expired. Sign in again.',
      );
    }
    final refreshDio = _refreshDioFactory(
      BaseOptions(
        baseUrl: _dio.options.baseUrl,
        connectTimeout: _dio.options.connectTimeout,
        receiveTimeout: _dio.options.receiveTimeout,
        sendTimeout: _dio.options.sendTimeout,
        headers: const {'Accept': 'application/json'},
      ),
    );
    try {
      final response = await refreshDio.post<Object?>(
        'auth/refresh',
        data: {'refreshToken': previous.refreshToken},
      );
      final body = jsonMap(response.data, label: 'Refresh response');
      await _sessionStore.write(SessionTokens.fromJson(body));
    } on DioException catch (error) {
      await _sessionStore.clear();
      throw ApiException.fromDio(error);
    } finally {
      refreshDio.close(force: true);
    }
  }

  void close() => _dio.close(force: true);
}
