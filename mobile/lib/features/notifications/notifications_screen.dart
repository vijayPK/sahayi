import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../shared/feedback.dart';
import '../jobs/job_screens.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<NotificationItem> _notifications = [];
  int _unread = 0;
  int _page = 1;
  int _total = 0;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({int? page}) async {
    final targetPage = page ?? _page;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repository = ref.read(sahayiRepositoryProvider);
      final (notifications, total) = await repository.notifications(
        page: targetPage,
      );
      final unread = await repository.unreadCount();
      if (mounted) {
        setState(() {
          _page = targetPage;
          _notifications = notifications;
          _total = total;
          _unread = unread;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAllRead() async {
    setState(() => _busy = true);
    try {
      await ref.read(sahayiRepositoryProvider).markAllRead();
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _open(NotificationItem item) async {
    if (item.readAt == null) {
      try {
        await ref.read(sahayiRepositoryProvider).markRead(item.id);
        await _load();
      } catch (error) {
        if (mounted) setState(() => _error = friendlyError(error));
        return;
      }
    }
    if (!mounted) return;
    if (item.referenceType == 'job' && item.referenceId != null) {
      final user = ref.read(sessionProvider).value;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => JobDetailsScreen(
            jobId: item.referenceId!,
            isPoster: user?.activeRole == 'JOB_POSTER',
            occurrenceId: item.occurrenceId,
          ),
        ),
      );
    } else {
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: _load,
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Notifications',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
            ),
            IconButton(
              onPressed: _load,
              tooltip: 'Refresh notifications',
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        Text('$_unread unread notification${_unread == 1 ? '' : 's'}'),
        if (_unread > 0) ...[
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: _busy ? null : _markAllRead,
              child: Text(_busy ? 'Updating…' : 'Mark all read'),
            ),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 10),
          ErrorBanner(_error!),
        ],
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_notifications.isEmpty)
          const EmptyPanel(
            title: 'You’re all caught up',
            message: 'Updates about your jobs and assignments appear here.',
            icon: Icons.notifications_none,
          )
        else
          ..._notifications.map(
            (notification) => Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Card(
                child: ListTile(
                  onTap: () => _open(notification),
                  leading: Icon(
                    notification.readAt == null
                        ? Icons.notifications_active_outlined
                        : Icons.notifications_none,
                    color: notification.readAt == null
                        ? Theme.of(context).colorScheme.primary
                        : null,
                  ),
                  title: Text(notification.title),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(notification.body),
                        const SizedBox(height: 6),
                        Text(
                          DateFormat.yMMMd().add_jm().format(
                            notification.createdAt.toLocal(),
                          ),
                          style: Theme.of(context).textTheme.labelSmall,
                        ),
                      ],
                    ),
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  isThreeLine: true,
                ),
              ),
            ),
          ),
        if (_total > 20)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Page $_page · $_total notifications'),
              Row(
                children: [
                  IconButton(
                    onPressed: _page > 1 && !_loading
                        ? () => _load(page: _page - 1)
                        : null,
                    icon: const Icon(Icons.chevron_left),
                  ),
                  IconButton(
                    onPressed: _page * 20 < _total && !_loading
                        ? () => _load(page: _page + 1)
                        : null,
                    icon: const Icon(Icons.chevron_right),
                  ),
                ],
              ),
            ],
          ),
        const SizedBox(height: 12),
        const Text(
          'Push notifications are optional. The secure in-app inbox remains available.',
        ),
      ],
    ),
  );
}
