import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/models/api_models.dart';
import 'providers.dart';
import 'theme.dart';
import '../features/auth/auth_screens.dart';
import '../features/home/main_shell.dart';
import '../shared/feedback.dart';

class SahayiApp extends StatelessWidget {
  const SahayiApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Sahayi',
    debugShowCheckedModeBanner: false,
    theme: buildSahayiTheme(),
    home: const SessionGate(),
  );
}

class SessionGate extends ConsumerWidget {
  const SessionGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    return session.when(
      loading: () => const LoadingPage(label: 'Starting Sahayi'),
      error: (error, _) => RetryPage(
        title: 'Could not restore your session',
        message: friendlyError(error),
        onRetry: () => ref.invalidate(sessionProvider),
      ),
      data: (UserProfile? user) =>
          user == null ? const SignInScreen() : const MainShell(),
    );
  }
}
