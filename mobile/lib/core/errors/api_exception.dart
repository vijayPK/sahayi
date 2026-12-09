import 'package:dio/dio.dart';

class ApiException implements Exception {
  const ApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.isNetworkError = false,
  });

  final String message;
  final int? statusCode;
  final String? code;
  final bool isNetworkError;

  factory ApiException.fromDio(DioException error) {
    if (error.error is ApiException) return error.error as ApiException;
    final response = error.response;
    final data = response?.data;
    final body = data is Map ? data : const <Object?, Object?>{};
    final message = body['error'];
    final code = body['code'];

    if (response == null) {
      final networkMessage = switch (error.type) {
        DioExceptionType.connectionTimeout ||
        DioExceptionType.sendTimeout ||
        DioExceptionType.receiveTimeout =>
          'The request timed out. Check your connection and try again.',
        DioExceptionType.connectionError =>
          'Could not reach Sahayi. Check your connection and try again.',
        _ => 'A network error interrupted the request. Try again.',
      };
      return ApiException(message: networkMessage, isNetworkError: true);
    }

    return ApiException(
      message: message is String
          ? message
          : 'The request could not be completed.',
      statusCode: response.statusCode,
      code: code is String ? code : null,
    );
  }

  @override
  String toString() => message;
}

Map<String, dynamic> jsonMap(Object? value, {String label = 'Response'}) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  throw FormatException('$label was not a JSON object');
}

String requiredString(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is String) return value;
  throw FormatException('Response field "$key" was missing or invalid');
}
