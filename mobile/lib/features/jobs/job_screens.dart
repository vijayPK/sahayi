import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../shared/feedback.dart';

class JobDetailsScreen extends ConsumerStatefulWidget {
  const JobDetailsScreen({
    required this.jobId,
    required this.isPoster,
    this.occurrenceId,
    super.key,
  });

  final String jobId;
  final bool isPoster;
  final String? occurrenceId;

  @override
  ConsumerState<JobDetailsScreen> createState() => _JobDetailsScreenState();
}

class _JobDetailsScreenState extends ConsumerState<JobDetailsScreen> {
  JobDetails? _job;
  List<Map<String, dynamic>> _history = [];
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
      final repository = ref.read(sahayiRepositoryProvider);
      final job = await repository.jobDetails(widget.jobId);
      final history = widget.isPoster
          ? await repository.jobHistory(widget.jobId)
          : <Map<String, dynamic>>[];
      if (mounted) {
        setState(() {
          _job = job;
          _history = history;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _setStatus(String status) async {
    setState(() => _busy = true);
    try {
      await ref.read(sahayiRepositoryProvider).updateJob(widget.jobId, {
        'status': status,
      });
      await _load();
    } catch (error) {
      _showMessage(friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel this job?'),
        content: const Text(
          'This cancels its open occurrences and cannot be undone. The API may reject cancellation if an occurrence has started.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep job'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Cancel job'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    setState(() => _busy = true);
    try {
      await ref.read(sahayiRepositoryProvider).cancelJob(widget.jobId);
      await _load();
    } catch (error) {
      _showMessage(friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit() async {
    final job = _job;
    if (job == null) return;
    final title = TextEditingController(text: job.title);
    final description = TextEditingController(text: job.description);
    final address = TextEditingController(text: job.address ?? '');
    final area = TextEditingController(text: job.areaName ?? '');
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Edit job details'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: title,
                maxLength: 120,
                decoration: const InputDecoration(labelText: 'Title'),
              ),
              TextField(
                controller: description,
                maxLength: 10000,
                minLines: 3,
                maxLines: 6,
                decoration: const InputDecoration(labelText: 'Description'),
              ),
              TextField(
                controller: address,
                maxLength: 500,
                decoration: const InputDecoration(labelText: 'Street address'),
              ),
              TextField(
                controller: area,
                maxLength: 160,
                decoration: const InputDecoration(labelText: 'General area'),
              ),
              const SizedBox(height: 8),
              const Text(
                'Category, coordinates, headcount, schedule, and recurrence cannot be changed through the API.',
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Close'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (saved == true) {
      setState(() => _busy = true);
      try {
        await ref.read(sahayiRepositoryProvider).updateJob(widget.jobId, {
          'title': title.text.trim(),
          'description': description.text.trim(),
          'address': address.text.trim(),
          'areaName': area.text.trim().isEmpty ? null : area.text.trim(),
        });
        await _load();
      } catch (error) {
        _showMessage(friendlyError(error));
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    }
    title.dispose();
    description.dispose();
    address.dispose();
    area.dispose();
  }

  Future<void> _accept(Occurrence occurrence) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Accept this occurrence?'),
        content: Text(
          'You are accepting ${DateFormat.yMMMd().add_jm().format(occurrence.scheduledStart.toLocal())}. The API will confirm your eligibility and the remaining capacity.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Not now'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Accept occurrence'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _busy = true);
    try {
      final result = await ref
          .read(sahayiRepositoryProvider)
          .acceptOccurrence(widget.jobId, occurrence.id);
      final positions = result['availablePositions'];
      await _load();
      _showMessage(
        'Occurrence accepted. ${positions is num ? positions.toInt() : 'Updated'} position(s) remain.',
      );
    } catch (error) {
      await _load();
      try {
        final (assignments, _) = await ref
            .read(sahayiRepositoryProvider)
            .acceptedJobs();
        final accepted = assignments.any(
          (assignment) =>
              assignment.occurrence.id == occurrence.id &&
              assignment.job.id == widget.jobId,
        );
        if (accepted) {
          _showMessage(
            'Your assignment is confirmed. The results have been refreshed.',
          );
        } else {
          _showMessage(
            '${friendlyError(error)} Results were refreshed; retry only if the occurrence is still open.',
          );
        }
      } catch (refreshError) {
        _showMessage(
          'The acceptance result is uncertain. Refresh your assignments before trying again. ${friendlyError(refreshError)}',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _showMessage(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.isPoster ? 'Job details' : 'Opportunity'),
      actions: [
        IconButton(
          tooltip: 'Refresh',
          onPressed: _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: _loading && _job == null
        ? const Center(child: CircularProgressIndicator())
        : _error != null && _job == null
        ? Padding(
            padding: const EdgeInsets.all(20),
            child: Center(child: ErrorBanner(_error!)),
          )
        : _job == null
        ? const EmptyPanel(
            title: 'Job not found',
            message: 'This job may no longer be available.',
          )
        : RefreshIndicator(
            onRefresh: _load,
            child: _buildDetails(context, _job!),
          ),
  );

  Widget _buildDetails(BuildContext context, JobDetails job) => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: 12)],
      Text(
        job.category.name.toUpperCase(),
        style: Theme.of(context).textTheme.labelLarge?.copyWith(
          color: Theme.of(context).colorScheme.primary,
          letterSpacing: 1.1,
        ),
      ),
      const SizedBox(height: 6),
      Text(job.title, style: Theme.of(context).textTheme.headlineSmall),
      const SizedBox(height: 10),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          _StatusChip(job.status),
          _StatusChip(job.jobType.replaceAll('_', ' ')),
          _StatusChip('${job.requiredEmployees} employees needed'),
        ],
      ),
      const SizedBox(height: 16),
      if (widget.isPoster) _posterActions(job),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'About the work',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 10),
              Text(job.description),
              if (job.areaName != null) ...[
                const SizedBox(height: 14),
                _DetailRow(label: 'General area', value: job.areaName!),
              ],
              if (job.address != null) ...[
                const SizedBox(height: 10),
                _DetailRow(label: 'Work address', value: job.address!),
              ],
              const SizedBox(height: 10),
              _DetailRow(
                label: 'Posted',
                value: DateFormat.yMMMd().format(job.createdAt.toLocal()),
              ),
              if (!widget.isPoster && job.address == null) ...[
                const SizedBox(height: 12),
                const Text(
                  'The exact address and contact information are available only after an authorized acceptance.',
                ),
              ],
            ],
          ),
        ),
      ),
      if (widget.isPoster && job.acceptedEmployees.isNotEmpty) ...[
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Accepted employees',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 12),
                for (final contact in job.acceptedEmployees)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const CircleAvatar(
                      child: Icon(Icons.person_outline),
                    ),
                    title: Text(contact.fullName),
                    subtitle: Text('${contact.email}\n${contact.mobileNumber}'),
                    isThreeLine: true,
                  ),
                const Text(
                  'Contacts are provided for you as the job owner, aggregated across this job’s occurrences.',
                ),
              ],
            ),
          ),
        ),
      ],
      if (!widget.isPoster && job.posterContact != null) ...[
        const SizedBox(height: 14),
        Card(
          child: ListTile(
            leading: const Icon(Icons.contact_phone_outlined),
            title: Text(job.posterContact!.fullName),
            subtitle: Text(
              '${job.posterContact!.email}\n${job.posterContact!.mobileNumber}',
            ),
            isThreeLine: true,
          ),
        ),
      ],
      const SizedBox(height: 22),
      Text('Occurrences', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 8),
      Text(
        '${job.occurrences.length} shown. Each date is scheduled and accepted independently.',
      ),
      const SizedBox(height: 12),
      if (job.occurrences.isEmpty)
        const EmptyPanel(
          title: 'No occurrences',
          message: 'No individual schedule dates were returned.',
        )
      else
        ...job.occurrences.map(
          (occurrence) => Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _OccurrenceCard(
              jobId: job.id,
              occurrence: occurrence,
              isPoster: widget.isPoster,
              isAssignedEmployee: !widget.isPoster && job.address != null,
              busy: _busy,
              onAccept: () => _accept(occurrence),
            ),
          ),
        ),
      if (widget.isPoster && _history.isNotEmpty) ...[
        const SizedBox(height: 14),
        Text('Recent activity', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        for (final event in _history.take(10))
          ListTile(
            dense: true,
            leading: const Icon(Icons.circle, size: 9),
            title: Text(
              (event['eventType'] as String? ?? 'Job update').replaceAll(
                '_',
                ' ',
              ),
            ),
            subtitle: Text(
              event['createdAt'] is String
                  ? DateFormat.yMMMd().add_jm().format(
                      DateTime.parse(event['createdAt'] as String).toLocal(),
                    )
                  : '',
            ),
          ),
      ],
    ],
  );

  Widget _posterActions(JobDetails job) => Padding(
    padding: const EdgeInsets.only(bottom: 14),
    child: Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        if (job.status == 'PUBLISHED')
          OutlinedButton.icon(
            onPressed: _busy ? null : () => _setStatus('PAUSED'),
            icon: const Icon(Icons.pause),
            label: const Text('Pause'),
          ),
        if (job.status == 'PAUSED')
          FilledButton.tonalIcon(
            onPressed: _busy ? null : () => _setStatus('PUBLISHED'),
            icon: const Icon(Icons.play_arrow),
            label: const Text('Publish'),
          ),
        if (!['CANCELLED', 'COMPLETED'].contains(job.status))
          OutlinedButton.icon(
            onPressed: _busy ? null : _edit,
            icon: const Icon(Icons.edit_outlined),
            label: const Text('Edit'),
          ),
        if (['PUBLISHED', 'PAUSED'].contains(job.status))
          TextButton.icon(
            onPressed: _busy ? null : _cancel,
            icon: const Icon(Icons.cancel_outlined),
            label: const Text('Cancel'),
          ),
      ],
    ),
  );
}

class _OccurrenceCard extends ConsumerStatefulWidget {
  const _OccurrenceCard({
    required this.jobId,
    required this.occurrence,
    required this.isPoster,
    required this.isAssignedEmployee,
    required this.busy,
    required this.onAccept,
  });

  final String jobId;
  final Occurrence occurrence;
  final bool isPoster;
  final bool isAssignedEmployee;
  final bool busy;
  final VoidCallback onAccept;

  @override
  ConsumerState<_OccurrenceCard> createState() => _OccurrenceCardState();
}

class _OccurrenceCardState extends ConsumerState<_OccurrenceCard> {
  CompletionStatus? _completion;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.isPoster || widget.isAssignedEmployee) _load();
  }

  Future<void> _load() async {
    try {
      final status = await ref
          .read(sahayiRepositoryProvider)
          .completionStatus(widget.jobId, widget.occurrence.id);
      if (mounted) {
        setState(() {
          _completion = status;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    }
  }

  Future<void> _confirmCompletion() async {
    setState(() => _busy = true);
    try {
      await ref
          .read(sahayiRepositoryProvider)
          .confirmCompletion(widget.jobId, widget.occurrence.id);
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              CircleAvatar(
                child: Text(
                  DateFormat(
                    'd',
                  ).format(widget.occurrence.scheduledStart.toLocal()),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      DateFormat.yMMMd().add_jm().format(
                        widget.occurrence.scheduledStart.toLocal(),
                      ),
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    Text(
                      'Ends ${DateFormat.jm().format(widget.occurrence.scheduledEnd.toLocal())} · ${widget.occurrence.requiredEmployees} needed',
                    ),
                  ],
                ),
              ),
              _StatusChip(widget.occurrence.status),
            ],
          ),
          const SizedBox(height: 12),
          Text('${widget.occurrence.availablePositions} position(s) open'),
          if (!widget.isPoster &&
              widget.occurrence.status == 'OPEN' &&
              widget.occurrence.availablePositions > 0) ...[
            const SizedBox(height: 12),
            FilledButton(
              onPressed: widget.busy ? null : widget.onAccept,
              child: Text(widget.busy ? 'Please wait…' : 'Accept this date'),
            ),
          ],
          if (_completion != null) ...[
            const Divider(height: 24),
            Text(
              _completion!.completed
                  ? 'Completed by all required participants'
                  : '${_completion!.confirmedEmployees} of ${_completion!.assignedEmployees} employees confirmed',
            ),
            const SizedBox(height: 4),
            Text(
              _completion!.posterConfirmed
                  ? 'Poster confirmed'
                  : 'Poster confirmation pending',
            ),
            if (!_completion!.completed &&
                (widget.isPoster || widget.isAssignedEmployee) &&
                (widget.isPoster ? !_completion!.posterConfirmed : true)) ...[
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: _busy ? null : _confirmCompletion,
                child: Text(_busy ? 'Confirming…' : 'Confirm completion'),
              ),
            ],
          ],
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ],
        ],
      ),
    ),
  );
}

class _StatusChip extends StatelessWidget {
  const _StatusChip(this.value);

  final String value;

  @override
  Widget build(BuildContext context) => Chip(
    visualDensity: VisualDensity.compact,
    label: Text(value),
    side: BorderSide.none,
    backgroundColor: Theme.of(context).colorScheme.secondaryContainer,
  );
}

class _DetailRow extends StatelessWidget {
  const _DetailRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      SizedBox(
        width: 110,
        child: Text(label, style: Theme.of(context).textTheme.labelLarge),
      ),
      Expanded(child: Text(value)),
    ],
  );
}
