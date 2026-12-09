import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../shared/feedback.dart';

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _identifier.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _signIn() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(sessionProvider.notifier)
          .signIn(_identifier.text.trim(), _password.text);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _open(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const _BrandHeader(
                  eyebrow: 'YOUR LOCAL WORK COMMUNITY',
                  title: 'Find work. Build trust.',
                  subtitle:
                      'Connect with people nearby, one opportunity at a time.',
                ),
                const SizedBox(height: 28),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(22),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'Welcome back',
                            style: Theme.of(context).textTheme.headlineSmall,
                          ),
                          const SizedBox(height: 18),
                          if (_error != null) ...[
                            ErrorBanner(_error!),
                            const SizedBox(height: 12),
                          ],
                          TextFormField(
                            controller: _identifier,
                            keyboardType: TextInputType.emailAddress,
                            autofillHints: const [
                              AutofillHints.username,
                              AutofillHints.email,
                            ],
                            decoration: const InputDecoration(
                              labelText: 'Email or mobile number',
                              prefixIcon: Icon(Icons.person_outline),
                            ),
                            validator: (value) =>
                                value == null || value.trim().isEmpty
                                ? 'Enter your email or mobile number'
                                : null,
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _password,
                            obscureText: true,
                            autofillHints: const [AutofillHints.password],
                            decoration: const InputDecoration(
                              labelText: 'Password',
                              prefixIcon: Icon(Icons.lock_outline),
                            ),
                            validator: (value) => value == null || value.isEmpty
                                ? 'Enter your password'
                                : null,
                            onFieldSubmitted: (_) => _signIn(),
                          ),
                          const SizedBox(height: 18),
                          FilledButton(
                            onPressed: _busy ? null : _signIn,
                            child: Text(_busy ? 'Signing in…' : 'Sign in'),
                          ),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(
                              onPressed: () =>
                                  _open(const ForgotPasswordScreen()),
                              child: const Text('Forgot password?'),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                OutlinedButton.icon(
                  onPressed: () => _open(const RegisterScreen()),
                  icon: const Icon(Icons.person_add_alt_1),
                  label: const Text('Create a Sahayi account'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () => _open(const EmailVerificationScreen()),
                  child: const Text('Verify or resend an email link'),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _mobile = TextEditingController();
  final _password = TextEditingController();
  final _place = TextEditingController();
  final _latitude = TextEditingController();
  final _longitude = TextEditingController();
  final Set<String> _roles = {'JOB_POSTER'};
  final Set<String> _categories = {};
  List<Category> _availableCategories = [];
  bool _loadingCategories = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadCategories();
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _mobile.dispose();
    _password.dispose();
    _place.dispose();
    _latitude.dispose();
    _longitude.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    setState(() => _loadingCategories = true);
    try {
      _availableCategories = await ref
          .read(sahayiRepositoryProvider)
          .categories();
      if (mounted) setState(() {});
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loadingCategories = false);
    }
  }

  bool get _hasEmployee => _roles.contains('EMPLOYEE');

  Future<void> _register() async {
    if (!_formKey.currentState!.validate()) return;
    if (_roles.isEmpty) {
      setState(() => _error = 'Choose at least one account role.');
      return;
    }
    if (_hasEmployee && _categories.isEmpty) {
      setState(() => _error = 'Choose at least one employee work category.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = <String, dynamic>{
        'fullName': _name.text.trim(),
        'email': _email.text.trim(),
        'mobileNumber': _mobile.text.trim(),
        'password': _password.text,
        'roles': _roles.toList(),
        'activeRole': _roles.first,
        'placeName': _place.text.trim().isEmpty ? null : _place.text.trim(),
        if (_hasEmployee)
          'location': {
            'latitude': double.parse(_latitude.text),
            'longitude': double.parse(_longitude.text),
          },
        if (_hasEmployee) 'categorySlugs': _categories.toList(),
      };
      await ref.read(sessionProvider.notifier).register(body);
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) => EmailVerificationScreen(email: _email.text.trim()),
          ),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _coordinateValidator(String? value, {required bool latitude}) {
    final number = double.tryParse(value ?? '');
    final min = latitude ? -90 : -180;
    final max = latitude ? 90 : 180;
    if (number == null || number < min || number > max) {
      return latitude
          ? 'Enter a latitude between -90 and 90'
          : 'Enter a longitude between -180 and 180';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Create account')),
    body: PagePadding(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 600),
          child: Form(
            key: _formKey,
            child: ListView(
              children: [
                Text(
                  'One account, your way',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                const Text('Choose Job Poster, Employee, or both.'),
                const SizedBox(height: 18),
                if (_error != null) ...[
                  ErrorBanner(_error!),
                  const SizedBox(height: 12),
                ],
                TextFormField(
                  controller: _name,
                  maxLength: 120,
                  textCapitalization: TextCapitalization.words,
                  autofillHints: const [AutofillHints.name],
                  decoration: const InputDecoration(labelText: 'Full name'),
                  validator: _required,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  decoration: const InputDecoration(labelText: 'Email address'),
                  validator: (value) =>
                      value != null &&
                          RegExp(
                            r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                          ).hasMatch(value.trim())
                      ? null
                      : 'Enter a valid email address',
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _mobile,
                  keyboardType: TextInputType.phone,
                  autofillHints: const [AutofillHints.telephoneNumber],
                  decoration: const InputDecoration(
                    labelText: 'Mobile number',
                    helperText: 'Include your country code, for example +1…',
                  ),
                  validator: (value) =>
                      value != null &&
                          RegExp(
                            r'^\+?[1-9][0-9\s().-]{7,20}$',
                          ).hasMatch(value.trim())
                      ? null
                      : 'Enter a valid international mobile number',
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _password,
                  obscureText: true,
                  autofillHints: const [AutofillHints.newPassword],
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    helperText:
                        'At least 12 characters; maximum 72 UTF-8 bytes.',
                  ),
                  validator: (value) => value == null || value.length < 12
                      ? 'Use at least 12 characters'
                      : null,
                ),
                const SizedBox(height: 16),
                Text(
                  'Account roles',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Job Poster'),
                  value: _roles.contains('JOB_POSTER'),
                  onChanged: (value) => setState(() {
                    if (value == true) {
                      _roles.add('JOB_POSTER');
                    } else {
                      _roles.remove('JOB_POSTER');
                    }
                  }),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Employee'),
                  value: _hasEmployee,
                  onChanged: (value) => setState(() {
                    if (value == true) {
                      _roles.add('EMPLOYEE');
                    } else {
                      _roles.remove('EMPLOYEE');
                      _categories.clear();
                    }
                  }),
                ),
                TextFormField(
                  controller: _place,
                  maxLength: 160,
                  decoration: const InputDecoration(
                    labelText: 'General area (optional)',
                  ),
                ),
                if (_hasEmployee) ...[
                  const SizedBox(height: 12),
                  Text(
                    'Service location',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const Text(
                    'Enter your approximate service coordinates. They are private and help match nearby work. The current API does not provide an edit endpoint.',
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _latitude,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                            signed: true,
                          ),
                          decoration: const InputDecoration(
                            labelText: 'Latitude',
                          ),
                          validator: (value) =>
                              _coordinateValidator(value, latitude: true),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _longitude,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                            signed: true,
                          ),
                          decoration: const InputDecoration(
                            labelText: 'Longitude',
                          ),
                          validator: (value) =>
                              _coordinateValidator(value, latitude: false),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Work categories',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  if (_loadingCategories)
                    const LinearProgressIndicator()
                  else if (_availableCategories.isEmpty)
                    OutlinedButton(
                      onPressed: _loadCategories,
                      child: const Text('Load categories'),
                    )
                  else
                    Wrap(
                      spacing: 8,
                      children: _availableCategories
                          .map(
                            (category) => FilterChip(
                              label: Text(category.name),
                              selected: _categories.contains(category.id),
                              onSelected: (selected) => setState(() {
                                if (selected) {
                                  _categories.add(category.id);
                                } else {
                                  _categories.remove(category.id);
                                }
                              }),
                            ),
                          )
                          .toList(),
                    ),
                ],
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: _busy ? null : _register,
                  child: Text(_busy ? 'Creating account…' : 'Create account'),
                ),
                const SizedBox(height: 12),
                const Text(
                  'Email verification is required before sign in. No administrator role is available for public registration.',
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class EmailVerificationScreen extends ConsumerStatefulWidget {
  const EmailVerificationScreen({this.email = '', super.key});

  final String email;

  @override
  ConsumerState<EmailVerificationScreen> createState() =>
      _EmailVerificationScreenState();
}

class _EmailVerificationScreenState
    extends ConsumerState<EmailVerificationScreen> {
  final _email = TextEditingController();
  final _token = TextEditingController();
  bool _busy = false;
  String? _message;
  String? _error;

  @override
  void initState() {
    super.initState();
    _email.text = widget.email;
  }

  @override
  void dispose() {
    _email.dispose();
    _token.dispose();
    super.dispose();
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
      _message = null;
    });
    try {
      final result = await action();
      if (mounted) setState(() => _message = result['message'] as String?);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Verify your email')),
    body: PagePadding(
      child: ListView(
        children: [
          Text(
            'Check your inbox',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text(
            'Open the verification link from Sahayi and paste its token here. You can also request a fresh email.',
          ),
          const SizedBox(height: 18),
          if (_error != null) ErrorBanner(_error!),
          if (_message != null) SuccessBanner(_message!),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email address'),
          ),
          const SizedBox(height: 12),
          FilledButton.tonal(
            onPressed: _busy
                ? null
                : () => _run(
                    () => ref
                        .read(sahayiRepositoryProvider)
                        .resendVerification(_email.text.trim()),
                  ),
            child: const Text('Resend verification email'),
          ),
          const SizedBox(height: 22),
          TextField(
            controller: _token,
            decoration: const InputDecoration(labelText: 'Verification token'),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy
                ? null
                : () => _run(
                    () => ref
                        .read(sahayiRepositoryProvider)
                        .verifyEmail(_token.text.trim()),
                  ),
            child: Text(_busy ? 'Checking…' : 'Verify email'),
          ),
        ],
      ),
    ),
  );
}

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _email = TextEditingController();
  bool _busy = false;
  String? _message;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _requestReset() async {
    setState(() {
      _busy = true;
      _message = null;
      _error = null;
    });
    try {
      final result = await ref
          .read(sahayiRepositoryProvider)
          .forgotPassword(_email.text.trim());
      if (mounted) setState(() => _message = result['message'] as String?);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Reset password')),
    body: PagePadding(
      child: ListView(
        children: [
          Text(
            'Forgot your password?',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text('We’ll send reset instructions if the account exists.'),
          const SizedBox(height: 18),
          if (_error != null) ErrorBanner(_error!),
          if (_message != null) SuccessBanner(_message!),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email address'),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _requestReset,
            child: Text(_busy ? 'Sending…' : 'Send reset instructions'),
          ),
          const SizedBox(height: 24),
          const _ResetPasswordForm(),
        ],
      ),
    ),
  );
}

class _ResetPasswordForm extends ConsumerStatefulWidget {
  const _ResetPasswordForm();

  @override
  ConsumerState<_ResetPasswordForm> createState() => _ResetPasswordFormState();
}

class _ResetPasswordFormState extends ConsumerState<_ResetPasswordForm> {
  final _token = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _message;
  String? _error;

  @override
  void dispose() {
    _token.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _reset() async {
    if (_password.text.length < 12) {
      setState(() => _error = 'Use a password of at least 12 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
      _error = null;
    });
    try {
      final result = await ref
          .read(sahayiRepositoryProvider)
          .resetPassword(_token.text.trim(), _password.text);
      if (mounted) {
        setState(() => _message = result['message'] as String?);
        _password.clear();
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Have a reset token?',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            ErrorBanner(_error!),
          ],
          if (_message != null) ...[
            const SizedBox(height: 12),
            SuccessBanner(_message!),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: _token,
            decoration: const InputDecoration(labelText: 'Reset token'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _password,
            obscureText: true,
            decoration: const InputDecoration(
              labelText: 'New password',
              helperText: 'At least 12 characters.',
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _reset,
            child: Text(_busy ? 'Updating…' : 'Set new password'),
          ),
        ],
      ),
    ),
  );
}

class _BrandHeader extends StatelessWidget {
  const _BrandHeader({
    required this.eyebrow,
    required this.title,
    required this.subtitle,
  });

  final String eyebrow;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        'sahayi.',
        style: Theme.of(context).textTheme.headlineMedium?.copyWith(
          color: Theme.of(context).colorScheme.primary,
          fontWeight: FontWeight.w800,
        ),
      ),
      const SizedBox(height: 22),
      Text(
        eyebrow,
        style: Theme.of(context).textTheme.labelLarge?.copyWith(
          color: Theme.of(context).colorScheme.primary,
          letterSpacing: 1.1,
          fontWeight: FontWeight.w700,
        ),
      ),
      const SizedBox(height: 8),
      Text(title, style: Theme.of(context).textTheme.headlineMedium),
      const SizedBox(height: 8),
      Text(subtitle, style: Theme.of(context).textTheme.bodyLarge),
    ],
  );
}

String? _required(String? value) =>
    value == null || value.trim().isEmpty ? 'This field is required' : null;
