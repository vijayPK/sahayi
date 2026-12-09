import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../shared/feedback.dart';
import '../jobs/job_screens.dart';

class EmployeeHomeScreen extends ConsumerStatefulWidget {
  const EmployeeHomeScreen({super.key});

  @override
  ConsumerState<EmployeeHomeScreen> createState() => _EmployeeHomeScreenState();
}

class _EmployeeHomeScreenState extends ConsumerState<EmployeeHomeScreen> {
  List<Assignment> _assignments = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final (assignments, _) = await ref
          .read(sahayiRepositoryProvider)
          .acceptedJobs();
      if (mounted) setState(() => _assignments = assignments);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleAvailability(UserProfile user) async {
    final next = user.availabilityStatus == 'available'
        ? 'unavailable'
        : 'available';
    setState(() => _busy = true);
    try {
      await ref.read(sahayiRepositoryProvider).setAvailability(next);
      await ref.read(sessionProvider.notifier).reloadProfile();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('You are now $next for new job matches.')),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(sessionProvider).value;
    final upcoming = _assignments
        .where(
          (assignment) =>
              assignment.occurrence.scheduledStart.isAfter(DateTime.now()) &&
              assignment.status == 'ACCEPTED',
        )
        .take(3)
        .toList();
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Hello, ${user?.fullName.split(' ').first ?? 'there'}',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text('Find local work that fits your schedule and skills.'),
          const SizedBox(height: 18),
          Card(
            color: Theme.of(context).colorScheme.primaryContainer,
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Your availability',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    user?.availabilityStatus == 'available'
                        ? 'You are open to new opportunities.'
                        : 'Set yourself available to appear in job matches.',
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton(
                    onPressed: user == null || _busy
                        ? null
                        : () => _toggleAvailability(user),
                    child: Text(
                      _busy
                          ? 'Updating…'
                          : user?.availabilityStatus == 'available'
                          ? 'Set unavailable'
                          : 'Set available',
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            ErrorBanner(_error!),
          ],
          const SizedBox(height: 20),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Upcoming assignments',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton(
                onPressed: _load,
                icon: const Icon(Icons.refresh),
                tooltip: 'Refresh assignments',
              ),
            ],
          ),
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_assignments.isEmpty)
            const EmptyPanel(
              title: 'No accepted assignments',
              message:
                  'Explore nearby jobs and accept the individual dates that work for you.',
              icon: Icons.search,
            )
          else if (upcoming.isEmpty)
            const EmptyPanel(
              title: 'No upcoming assignments',
              message: 'Explore nearby work to find your next opportunity.',
              icon: Icons.search,
            )
          else
            ...upcoming.map(
              (assignment) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _AssignmentCard(
                  assignment: assignment,
                  onChanged: _load,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class DiscoverScreen extends ConsumerStatefulWidget {
  const DiscoverScreen({super.key});

  @override
  ConsumerState<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends ConsumerState<DiscoverScreen> {
  List<Category> _categories = [];
  List<DiscoveryJob> _jobs = [];
  String _categoryId = '';
  String? _date;
  int _radiusKm = 5;
  int _page = 1;
  bool _hasMore = false;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadCategories();
    _loadJobs();
  }

  Future<void> _loadCategories() async {
    try {
      final categories = await ref.read(sahayiRepositoryProvider).categories();
      if (mounted) setState(() => _categories = categories);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    }
  }

  Future<void> _loadJobs({int page = 1, bool append = false}) async {
    setState(() {
      _loading = !append;
      _loadingMore = append;
      _error = null;
    });
    try {
      final result = await ref
          .read(sahayiRepositoryProvider)
          .availableJobs(
            radiusKm: _radiusKm,
            page: page,
            categoryId: _categoryId,
            date: _date,
          );
      if (mounted) {
        setState(() {
          _jobs = append ? [..._jobs, ...result.jobs] : result.jobs;
          _page = page;
          _hasMore = result.hasMore;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  Future<void> _chooseDate() async {
    final now = DateTime.now();
    final selected = await showDatePicker(
      context: context,
      initialDate: _date == null ? now : DateTime.parse(_date!),
      firstDate: now,
      lastDate: DateTime(now.year + 2),
    );
    if (selected == null || !mounted) return;
    setState(
      () => _date =
          '${selected.year.toString().padLeft(4, '0')}-${selected.month.toString().padLeft(2, '0')}-${selected.day.toString().padLeft(2, '0')}',
    );
    await _loadJobs();
  }

  Future<void> _accept(DiscoveryJob job) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Accept this occurrence?'),
        content: Text(
          '${job.title} · ${DateFormat.yMMMd().add_jm().format(job.scheduledStart.toLocal())}. Your acceptance is subject to server-side availability and eligibility.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Not now'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Accept'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _loadingMore = true);
    try {
      final result = await ref
          .read(sahayiRepositoryProvider)
          .acceptOccurrence(job.id, job.occurrenceId);
      await _loadJobs();
      if (mounted) {
        final positions = result['availablePositions'];
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Occurrence accepted. ${positions is num ? positions.toInt() : 'Updated'} position(s) remain.',
            ),
          ),
        );
      }
    } catch (error) {
      String message =
          '${friendlyError(error)} Search results and assignments are being refreshed.';
      try {
        final (assignments, _) = await ref
            .read(sahayiRepositoryProvider)
            .acceptedJobs();
        final accepted = assignments.any(
          (assignment) =>
              assignment.job.id == job.id &&
              assignment.occurrence.id == job.occurrenceId,
        );
        if (accepted) {
          message =
              'Your assignment is confirmed. Search results were refreshed.';
        } else {
          await _loadJobs();
          message =
              '${friendlyError(error)} The latest results were loaded. Retry only if this occurrence is still listed.';
        }
      } catch (refreshError) {
        message =
            'Acceptance could not be confirmed. Refresh your assignments before trying again. ${friendlyError(refreshError)}';
      }
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(message)));
      }
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: _loadJobs,
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Find work nearby',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        const Text(
          'Discovery uses your saved service location and the API’s availability rules. Exact addresses are never shown in search results.',
        ),
        const SizedBox(height: 14),
        DropdownButtonFormField<String>(
          initialValue: _categoryId,
          decoration: const InputDecoration(labelText: 'Category'),
          items: [
            const DropdownMenuItem(value: '', child: Text('All categories')),
            ..._categories.map(
              (category) => DropdownMenuItem(
                value: category.id,
                child: Text(category.name),
              ),
            ),
          ],
          onChanged: (value) {
            setState(() => _categoryId = value ?? '');
            _loadJobs();
          },
        ),
        const SizedBox(height: 10),
        DropdownButtonFormField<int>(
          initialValue: _radiusKm,
          decoration: const InputDecoration(labelText: 'Search radius'),
          items: const [5, 10, 20, 30]
              .map(
                (radius) =>
                    DropdownMenuItem(value: radius, child: Text('$radius km')),
              )
              .toList(),
          onChanged: (value) {
            setState(() => _radiusKm = value ?? 5);
            _loadJobs();
          },
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: _chooseDate,
          icon: const Icon(Icons.calendar_today_outlined),
          label: Text(_date ?? 'Any date'),
        ),
        if (_date != null)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: () {
                setState(() => _date = null);
                _loadJobs();
              },
              child: const Text('Clear date'),
            ),
          ),
        const SizedBox(height: 14),
        if (_error != null) ErrorBanner(_error!),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_jobs.isEmpty)
          EmptyPanel(
            title: _error == null
                ? 'No matches in this search'
                : 'Results unavailable',
            message: _error == null
                ? 'Try a wider radius, another date, or a different category.'
                : 'Check your connection and employee location, then refresh.',
            icon: Icons.search_off,
          )
        else
          ..._jobs.map(
            (job) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _DiscoveryCard(
                job: job,
                busy: _loadingMore,
                onAccept: () => _accept(job),
                onDetails: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => JobDetailsScreen(
                      jobId: job.id,
                      isPoster: false,
                      occurrenceId: job.occurrenceId,
                    ),
                  ),
                ),
              ),
            ),
          ),
        if (_hasMore)
          OutlinedButton(
            onPressed: _loadingMore
                ? null
                : () => _loadJobs(page: _page + 1, append: true),
            child: Text(_loadingMore ? 'Loading…' : 'Load more'),
          ),
      ],
    ),
  );
}

class AssignmentsScreen extends ConsumerStatefulWidget {
  const AssignmentsScreen({super.key});

  @override
  ConsumerState<AssignmentsScreen> createState() => _AssignmentsScreenState();
}

class _AssignmentsScreenState extends ConsumerState<AssignmentsScreen> {
  List<Assignment> _assignments = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final (assignments, _) = await ref
          .read(sahayiRepositoryProvider)
          .acceptedJobs();
      if (mounted) setState(() => _assignments = assignments);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: _load,
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'My assignments',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 14),
        if (_error != null) ErrorBanner(_error!),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_assignments.isEmpty)
          const EmptyPanel(
            title: 'No accepted assignments',
            message: 'Accept individual occurrences to see them here.',
            icon: Icons.assignment_outlined,
          )
        else
          ..._assignments.map(
            (assignment) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _AssignmentCard(assignment: assignment, onChanged: _load),
            ),
          ),
      ],
    ),
  );
}

class _AssignmentCard extends ConsumerStatefulWidget {
  const _AssignmentCard({required this.assignment, required this.onChanged});

  final Assignment assignment;
  final Future<void> Function() onChanged;

  @override
  ConsumerState<_AssignmentCard> createState() => _AssignmentCardState();
}

class _AssignmentCardState extends ConsumerState<_AssignmentCard> {
  bool _busy = false;
  String? _error;

  Future<void> _withdraw() async {
    final reason = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Withdraw from this occurrence?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'The Job Poster will be notified. The API enforces the 24-hour cutoff.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reason,
              maxLength: 500,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Reason (optional)'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Keep assignment'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, reason.text),
            child: const Text('Withdraw'),
          ),
        ],
      ),
    );
    reason.dispose();
    if (result == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(sahayiRepositoryProvider)
          .withdrawOccurrence(
            widget.assignment.job.id,
            widget.assignment.occurrence.id,
            reason: result.trim().isEmpty ? null : result.trim(),
          );
      await widget.onChanged();
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final assignment = widget.assignment;
    final occurrence = assignment.occurrence;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    assignment.job.category.name,
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                ),
                Chip(
                  label: Text(occurrence.status),
                  visualDensity: VisualDensity.compact,
                ),
              ],
            ),
            Text(
              assignment.job.title,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 6),
            Text(
              DateFormat.yMMMd().add_jm().format(
                occurrence.scheduledStart.toLocal(),
              ),
            ),
            if (assignment.job.areaName != null) Text(assignment.job.areaName!),
            const SizedBox(height: 10),
            Text(assignment.job.description),
            if (assignment.job.address != null) ...[
              const SizedBox(height: 12),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.location_on_outlined),
                title: const Text('Work address'),
                subtitle: Text(assignment.job.address!),
              ),
            ],
            _AssignmentCompletion(
              jobId: assignment.job.id,
              occurrenceId: occurrence.id,
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              ErrorBanner(_error!),
            ],
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextButton.icon(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => JobDetailsScreen(
                          jobId: assignment.job.id,
                          isPoster: false,
                          occurrenceId: occurrence.id,
                        ),
                      ),
                    ),
                    icon: const Icon(Icons.open_in_new),
                    label: const Text('Open details'),
                  ),
                ),
                if (assignment.status == 'ACCEPTED')
                  TextButton(
                    onPressed: _busy || !assignment.withdrawalEligible
                        ? null
                        : _withdraw,
                    child: Text(
                      _busy
                          ? 'Updating…'
                          : assignment.withdrawalEligible
                          ? 'Withdraw'
                          : 'Withdrawal closed',
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _AssignmentCompletion extends ConsumerStatefulWidget {
  const _AssignmentCompletion({
    required this.jobId,
    required this.occurrenceId,
  });

  final String jobId;
  final String occurrenceId;

  @override
  ConsumerState<_AssignmentCompletion> createState() =>
      _AssignmentCompletionState();
}

class _AssignmentCompletionState extends ConsumerState<_AssignmentCompletion> {
  CompletionStatus? _status;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final status = await ref
          .read(sahayiRepositoryProvider)
          .completionStatus(widget.jobId, widget.occurrenceId);
      if (mounted) setState(() => _status = status);
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    }
  }

  Future<void> _confirm() async {
    setState(() => _busy = true);
    try {
      await ref
          .read(sahayiRepositoryProvider)
          .confirmCompletion(widget.jobId, widget.occurrenceId);
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 14),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_status != null) ...[
          const Divider(),
          Text(
            _status!.completed
                ? 'Completion confirmed by all participants'
                : '${_status!.confirmedEmployees} of ${_status!.assignedEmployees} employees confirmed',
          ),
          if (!_status!.completed)
            OutlinedButton(
              onPressed: _busy ? null : _confirm,
              child: Text(_busy ? 'Confirming…' : 'Confirm my completion'),
            ),
        ],
        if (_error != null)
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
      ],
    ),
  );
}

class _DiscoveryCard extends StatelessWidget {
  const _DiscoveryCard({
    required this.job,
    required this.busy,
    required this.onAccept,
    required this.onDetails,
  });

  final DiscoveryJob job;
  final bool busy;
  final VoidCallback onAccept;
  final VoidCallback onDetails;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            children: [
              Chip(
                label: Text(job.category.name),
                visualDensity: VisualDensity.compact,
              ),
              Chip(
                label: Text('${job.distanceKm.toStringAsFixed(1)} km'),
                visualDensity: VisualDensity.compact,
              ),
            ],
          ),
          Text(job.title, style: Theme.of(context).textTheme.titleLarge),
          Text(job.areaName ?? 'Local area'),
          const SizedBox(height: 8),
          Text(job.description, maxLines: 4, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 10),
          Text(
            DateFormat.yMMMd().add_jm().format(job.scheduledStart.toLocal()),
          ),
          Text(
            '${job.durationMinutes} min · ${job.availablePositions} of ${job.requiredEmployees} positions open',
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextButton(
                  onPressed: onDetails,
                  child: const Text('View details'),
                ),
              ),
              Expanded(
                child: FilledButton(
                  onPressed: busy || job.availablePositions < 1
                      ? null
                      : onAccept,
                  child: const Text('Accept date'),
                ),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}
