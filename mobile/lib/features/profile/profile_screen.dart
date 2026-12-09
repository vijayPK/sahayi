import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../core/notifications/push_service.dart';
import '../../shared/feedback.dart';

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _mobile = TextEditingController();
  final _place = TextEditingController();
  final _currentPassword = TextEditingController();
  final _newPassword = TextEditingController();
  List<Category> _categories = [];
  bool _controllersLoaded = false;
  bool _busy = false;
  String? _error;
  String? _message;

  @override
  void initState() {
    super.initState();
    final user = ref.read(sessionProvider).value;
    if (user != null) _setControllers(user);
    _loadCategories();
  }

  void _setControllers(UserProfile user) {
    _name.text = user.fullName;
    _email.text = user.email;
    _mobile.text = user.mobileNumber;
    _place.text = user.placeName ?? '';
    _controllersLoaded = true;
  }

  Future<void> _loadCategories() async {
    try {
      final categories = await ref.read(sahayiRepositoryProvider).categories();
      if (mounted) setState(() => _categories = categories);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _mobile.dispose();
    _place.dispose();
    _currentPassword.dispose();
    _newPassword.dispose();
    super.dispose();
  }

  Future<void> _saveProfile() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
      _message = null;
    });
    try {
      final (_, needsVerification) = await ref
          .read(sessionProvider.notifier)
          .updateProfile({
            'fullName': _name.text.trim(),
            'email': _email.text.trim(),
            'mobileNumber': _mobile.text.trim(),
            'placeName': _place.text.trim().isEmpty ? null : _place.text.trim(),
          });
      if (needsVerification) {
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Verify your new email'),
            content: const Text(
              'The API has sent a verification link to the new address and signed out existing sessions. Verify that address before signing in again.',
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Continue'),
              ),
            ],
          ),
        );
        await ref.read(sessionProvider.notifier).clearLocal();
      } else if (mounted) {
        setState(() => _message = 'Your profile was updated.');
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _changePassword() async {
    if (_newPassword.text.length < 12) {
      setState(() => _error = 'Use a new password of at least 12 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _message = null;
    });
    try {
      final response = await ref
          .read(sahayiRepositoryProvider)
          .changePassword(_currentPassword.text, _newPassword.text);
      await ref.read(sessionProvider.notifier).clearLocal();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              response['message'] as String? ??
                  'Password changed. Sign in again.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _signOutAll() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign out all sessions?'),
        content: const Text(
          'This revokes your Sahayi sessions on all devices.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign out all'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      try {
        await PushService.unregisterDevice(ref.read(sahayiRepositoryProvider));
      } catch (error) {
        if (mounted) {
          setState(
            () => _message =
                'Push device could not be deactivated: ${friendlyError(error)}',
          );
        }
      }
      await ref.read(sessionProvider.notifier).signOutAll();
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(sessionProvider).value;
    if (user == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (!_controllersLoaded) _setControllers(user);
    final categoryNames = user.employeeCategories.map((slug) {
      for (final category in _categories) {
        if (category.id == slug) return category.name;
      }
      return slug;
    }).toList();
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text('My profile', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        const Text('Your account details and service profile.'),
        const SizedBox(height: 16),
        if (_error != null) ErrorBanner(_error!),
        if (_message != null) SuccessBanner(_message!),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 26,
                  child: Text(user.fullName.characters.first.toUpperCase()),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        user.fullName,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      Text(
                        user.activeRole == 'EMPLOYEE'
                            ? 'Employee'
                            : 'Job Poster',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Personal details',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _name,
                    maxLength: 120,
                    decoration: const InputDecoration(labelText: 'Full name'),
                    validator: _required,
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Email address',
                    ),
                    validator: (value) =>
                        value != null &&
                            RegExp(
                              r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                            ).hasMatch(value.trim())
                        ? null
                        : 'Enter a valid email address',
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _mobile,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Mobile number',
                    ),
                    validator: (value) =>
                        value != null &&
                            RegExp(
                              r'^\+?[1-9][0-9\s().-]{7,20}$',
                            ).hasMatch(value.trim())
                        ? null
                        : 'Enter a valid international number',
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: _place,
                    maxLength: 160,
                    decoration: const InputDecoration(
                      labelText: 'General area name',
                    ),
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    onPressed: _busy ? null : _saveProfile,
                    child: Text(_busy ? 'Saving…' : 'Save supported fields'),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Account information',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 14),
                _ReadOnlyRow(
                  label: 'Assigned roles',
                  value: user.roles
                      .map(
                        (role) =>
                            role == 'JOB_POSTER' ? 'Job Poster' : 'Employee',
                      )
                      .join(', '),
                ),
                _ReadOnlyRow(
                  label: 'Email verified',
                  value: user.emailVerified ? 'Yes' : 'No',
                ),
                _ReadOnlyRow(
                  label: 'Mobile verified',
                  value: user.mobileVerified ? 'Yes' : 'No',
                ),
                _ReadOnlyRow(
                  label: 'Availability',
                  value: user.availabilityStatus ?? 'Not set',
                ),
                _ReadOnlyRow(
                  label: 'Service coordinates',
                  value: user.location == null
                      ? 'Not set'
                      : '${user.location!.latitude.toStringAsFixed(5)}, ${user.location!.longitude.toStringAsFixed(5)}',
                ),
                _ReadOnlyRow(
                  label: 'Employee categories',
                  value: categoryNames.isEmpty
                      ? 'None selected'
                      : categoryNames.join(', '),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Employee coordinates and categories are read-only because the API does not provide an update endpoint.',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Change password',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _currentPassword,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Current password',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _newPassword,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'New password',
                    helperText: 'At least 12 characters.',
                  ),
                ),
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: _busy ? null : _changePassword,
                  child: const Text('Change and sign in again'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        OutlinedButton.icon(
          onPressed: _busy ? null : _signOutAll,
          icon: const Icon(Icons.logout),
          label: const Text('Sign out all sessions'),
        ),
      ],
    );
  }
}

class _ReadOnlyRow extends StatelessWidget {
  const _ReadOnlyRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 140,
          child: Text(label, style: Theme.of(context).textTheme.labelLarge),
        ),
        Expanded(child: Text(value)),
      ],
    ),
  );
}

String? _required(String? value) =>
    value == null || value.trim().isEmpty ? 'This field is required' : null;
