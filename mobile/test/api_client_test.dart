import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahayi_mobile/core/models/api_models.dart';
import 'package:sahayi_mobile/core/network/api_client.dart';
import 'package:sahayi_mobile/core/storage/session_store.dart';

void main() {
  test('concurrent unauthorized requests share one token refresh', () async {
    final store = _MemorySessionStore(
      const SessionTokens(accessToken: 'expired', refreshToken: 'refresh-old'),
    );
    var refreshRequests = 0;
    final protectedAdapter = _TestAdapter((options) async {
      final authorized = options.headers['Authorization'] == 'Bearer fresh';
      return ResponseBody.fromString(
        jsonEncode(authorized ? {'ok': true} : {'error': 'expired'}),
        authorized ? 200 : 401,
        headers: {
          'content-type': ['application/json'],
        },
      );
    });
    final refreshAdapter = _TestAdapter((options) async {
      refreshRequests++;
      await Future<void>.delayed(const Duration(milliseconds: 25));
      return ResponseBody.fromString(
        jsonEncode({'accessToken': 'fresh', 'refreshToken': 'refresh-new'}),
        200,
        headers: {
          'content-type': ['application/json'],
        },
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://example.test/api/v1/'))
      ..httpClientAdapter = protectedAdapter;
    final client = ApiClient(
      sessionStore: store,
      onSessionExpired: () async {},
      dio: dio,
      refreshDioFactory: (options) =>
          Dio(options)..httpClientAdapter = refreshAdapter,
    );

    try {
      final results = await Future.wait([
        client.request('/protected/one'),
        client.request('/protected/two'),
      ]);

      expect(results, everyElement({'ok': true}));
      expect(refreshRequests, 1);
      expect(store.tokens?.refreshToken, 'refresh-new');
    } finally {
      client.close();
    }
  });
}

class _MemorySessionStore implements SessionStore {
  _MemorySessionStore(this.tokens);

  SessionTokens? tokens;

  @override
  Future<void> clear() async => tokens = null;

  @override
  Future<SessionTokens?> read() async => tokens;

  @override
  Future<void> write(SessionTokens value) async => tokens = value;
}

class _TestAdapter implements HttpClientAdapter {
  _TestAdapter(this.handle);

  final Future<ResponseBody> Function(RequestOptions options) handle;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handle(options);

  @override
  void close({bool force = false}) {}
}
