import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/config/app_config.dart';
import '../core/errors/api_exception.dart';
import '../core/models/api_models.dart';
import '../core/network/api_client.dart';
import '../core/storage/session_store.dart';
import '../data/sahayi_repository.dart';

final sessionStoreProvider = Provider<SessionStore>((ref) {
  return SecureSessionStore();
});

final apiClientProvider = Provider<ApiClient>((ref) {
  final client = ApiClient(
    sessionStore: ref.watch(sessionStoreProvider),
    onSessionExpired: () => ref.read(sessionProvider.notifier).expire(),
    baseUrl: AppConfig.apiBaseUrl,
  );
  ref.onDispose(client.close);
  return client;
});

final sahayiRepositoryProvider = Provider<SahayiRepository>((ref) {
  return SahayiRepository(ref.watch(apiClientProvider));
});

final sessionProvider = AsyncNotifierProvider<SessionController, UserProfile?>(
  SessionController.new,
);

class SessionController extends AsyncNotifier<UserProfile?> {
  @override
  Future<UserProfile?> build() async {
    final tokens = await ref.read(sessionStoreProvider).read();
    if (tokens == null) return null;
    try {
      return await ref.read(sahayiRepositoryProvider).profile();
    } on ApiException catch (error) {
      if (error.statusCode == 401) {
        await ref.read(sessionStoreProvider).clear();
        return null;
      }
      rethrow;
    }
  }

  Future<UserProfile> signIn(String identifier, String password) async {
    final (tokens, user) = await ref
        .read(sahayiRepositoryProvider)
        .login(identifier, password);
    await ref.read(sessionStoreProvider).write(tokens);
    state = AsyncData(user);
    return user;
  }

  Future<Map<String, dynamic>> register(Map<String, dynamic> body) =>
      ref.read(sahayiRepositoryProvider).register(body);

  Future<void> switchRole(String role) async {
    final user = await ref.read(sahayiRepositoryProvider).switchRole(role);
    state = AsyncData(user);
  }

  Future<void> reloadProfile() async {
    final user = await ref.read(sahayiRepositoryProvider).profile();
    state = AsyncData(user);
  }

  Future<(UserProfile, bool)> updateProfile(Map<String, dynamic> body) async {
    final result = await ref.read(sahayiRepositoryProvider).updateProfile(body);
    state = AsyncData(result.$1);
    return result;
  }

  Future<void> signOut() async {
    final store = ref.read(sessionStoreProvider);
    final tokens = await store.read();
    try {
      await ref.read(sahayiRepositoryProvider).logout(tokens?.refreshToken);
    } finally {
      await store.clear();
      state = const AsyncData(null);
    }
  }

  Future<void> signOutAll() async {
    await ref.read(sahayiRepositoryProvider).logoutAll();
    await clearLocal();
  }

  Future<void> clearLocal() async {
    await ref.read(sessionStoreProvider).clear();
    state = const AsyncData(null);
  }

  Future<void> expire() async {
    await ref.read(sessionStoreProvider).clear();
    state = const AsyncData(null);
  }
}
