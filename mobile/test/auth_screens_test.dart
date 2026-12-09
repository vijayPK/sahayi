import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahayi_mobile/features/auth/auth_screens.dart';

void main() {
  testWidgets('sign-in form requires an identifier and password', (
    tester,
  ) async {
    await tester.pumpWidget(
      const ProviderScope(child: MaterialApp(home: SignInScreen())),
    );

    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();

    expect(find.text('Enter your email or mobile number'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
  });
}
