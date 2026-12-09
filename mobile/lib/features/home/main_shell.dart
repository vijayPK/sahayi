import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../core/notifications/push_service.dart';
import '../../shared/feedback.dart';
import '../jobs/job_screens.dart';
import '../notifications/notifications_screen.dart';
import '../profile/profile_screen.dart';
import '../poster/poster_screens.dart';
import '../employee/employee_screens.dart';

class MainShell extends ConsumerStatefulWidget {
  const MainShell({super.key});

  @override
  ConsumerState<MainShell> createState() => _MainShellState();
}

class _MainShellState extends ConsumerState<MainShell> {
  int _index = 0;
  int _unread = 0;
  String? _pushError;
  StreamSubscription<Map<String, String>>? _tapSubscription;
  StreamSubscription<String>? _tokenSubscription;

  @override
  void initState() {
    super.initState();
    _loadUnread();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _configurePush();
    });
  }

  @override
  void dispose() {
    _tapSubscription?.cancel();
    _tokenSubscription?.cancel();
    super.dispose();
  }

  UserProfile? get _user => ref.read(sessionProvider).value;

  bool get _isPoster => _user?.activeRole == 'JOB_POSTER';

  List<Widget> _pages() => _isPoster
      ? const [
          PosterHomeScreen(),
          PosterJobsScreen(),
          NotificationsScreen(),
          ProfileScreen(),
        ]
      : const [
          EmployeeHomeScreen(),
          DiscoverScreen(),
          AssignmentsScreen(),
          NotificationsScreen(),
          ProfileScreen(),
        ];

  List<NavigationDestination> _destinations() => _isPoster
      ? [
          const NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          const NavigationDestination(
            icon: Icon(Icons.work_outline),
            selectedIcon: Icon(Icons.work),
            label: 'My jobs',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: _unread > 0,
              label: Text(_unread > 99 ? '99+' : '$_unread'),
              child: const Icon(Icons.notifications_outlined),
            ),
            selectedIcon: const Icon(Icons.notifications),
            label: 'Inbox',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ]
      : [
          const NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          const NavigationDestination(
            icon: Icon(Icons.search),
            selectedIcon: Icon(Icons.travel_explore),
            label: 'Discover',
          ),
          const NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'Assignments',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: _unread > 0,
              label: Text(_unread > 99 ? '99+' : '$_unread'),
              child: const Icon(Icons.notifications_outlined),
            ),
            selectedIcon: const Icon(Icons.notifications),
            label: 'Inbox',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ];

  Future<void> _loadUnread() async {
    try {
      final count = await ref.read(sahayiRepositoryProvider).unreadCount();
      if (mounted) setState(() => _unread = count);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(friendlyError(error))));
      }
    }
  }

  Future<void> _configurePush() async {
    if (!PushService.isReady) return;
    final repository = ref.read(sahayiRepositoryProvider);
    _tapSubscription = PushService.tapEvents.listen(_openPushTarget);
    final pendingTap = PushService.takePendingTap();
    if (pendingTap != null) _openPushTarget(pendingTap);
    _tokenSubscription = PushService.onTokenRefresh((_) async {
      try {
        await PushService.registerDevice(repository);
      } catch (error) {
        if (mounted) {
          setState(
            () => _pushError =
                'Push registration could not be refreshed: ${friendlyError(error)}',
          );
        }
      }
    });
    try {
      await PushService.registerDevice(repository);
    } catch (error) {
      if (mounted) {
        setState(
          () => _pushError =
              'Push registration is unavailable. The in-app inbox remains active. ${friendlyError(error)}',
        );
      }
    }
  }

  void _openPushTarget(Map<String, String> data) {
    final jobId = data['referenceId'] ?? data['jobId'];
    if ((data['referenceType'] != 'job' && data['jobId'] == null) ||
        jobId == null ||
        jobId.isEmpty) {
      setState(() => _index = _isPoster ? 2 : 3);
      return;
    }
    final user = _user;
    if (user == null) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => JobDetailsScreen(
          jobId: jobId,
          isPoster: user.activeRole == 'JOB_POSTER',
          occurrenceId: data['occurrenceId'],
        ),
      ),
    );
  }

  Future<void> _switchRole(String? role) async {
    if (role == null || role == _user?.activeRole) return;
    try {
      await ref.read(sessionProvider.notifier).switchRole(role);
      if (mounted) {
        setState(() {
          _index = 0;
          _pushError = null;
        });
        await _loadUnread();
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(friendlyError(error))));
      }
    }
  }

  Future<void> _signOut() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign out?'),
        content: const Text(
          'This removes the Sahayi session from this device.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Stay'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    String? warning;
    try {
      await PushService.unregisterDevice(ref.read(sahayiRepositoryProvider));
    } catch (error) {
      warning =
          'The push device could not be deactivated: ${friendlyError(error)}';
    }
    try {
      await ref.read(sessionProvider.notifier).signOut();
    } catch (error) {
      warning = warning == null
          ? 'Signed out on this device, but server logout could not be confirmed: ${friendlyError(error)}'
          : '$warning Server logout could not be confirmed: ${friendlyError(error)}';
    }
    if (mounted && warning != null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(warning)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(sessionProvider).value;
    if (user == null) return const LoadingPage(label: 'Loading your account');
    final pages = _pages();
    final inboxIndex = _isPoster ? 2 : 3;
    return PopScope(
      canPop: _index == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _index != 0) setState(() => _index = 0);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('sahayi.'),
              Text(
                _isPoster ? 'Job Poster workspace' : 'Employee workspace',
                style: Theme.of(context).textTheme.labelSmall,
              ),
            ],
          ),
          actions: [
            if (user.roles.length > 1)
              PopupMenuButton<String>(
                tooltip: 'Switch active role',
                icon: const Icon(Icons.swap_horiz),
                initialValue: user.activeRole,
                onSelected: _switchRole,
                itemBuilder: (context) => [
                  if (user.roles.contains('JOB_POSTER'))
                    const PopupMenuItem(
                      value: 'JOB_POSTER',
                      child: Text('Job Poster'),
                    ),
                  if (user.roles.contains('EMPLOYEE'))
                    const PopupMenuItem(
                      value: 'EMPLOYEE',
                      child: Text('Employee'),
                    ),
                ],
              ),
            IconButton(
              tooltip: 'Sign out',
              onPressed: _signOut,
              icon: const Icon(Icons.logout),
            ),
          ],
        ),
        body: Column(
          children: [
            if (_pushError != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: ErrorBanner(_pushError!),
              ),
            Expanded(
              child: IndexedStack(
                index: _index.clamp(0, pages.length - 1),
                children: pages,
              ),
            ),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _index.clamp(0, pages.length - 1),
          destinations: _destinations(),
          onDestinationSelected: (index) {
            setState(() => _index = index);
            if (index == inboxIndex) _loadUnread();
          },
        ),
        floatingActionButton: _isPoster && _index == 0
            ? FloatingActionButton.extended(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const CreateJobScreen(),
                  ),
                ),
                icon: const Icon(Icons.add),
                label: const Text('Post a job'),
              )
            : null,
      ),
    );
  }
}
