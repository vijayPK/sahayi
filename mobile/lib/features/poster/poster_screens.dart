import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../core/models/api_models.dart';
import '../../shared/feedback.dart';
import '../jobs/job_screens.dart';

class PosterHomeScreen extends ConsumerStatefulWidget {
  const PosterHomeScreen({super.key});

  @override
  ConsumerState<PosterHomeScreen> createState() => _PosterHomeScreenState();
}

class _PosterHomeScreenState extends ConsumerState<PosterHomeScreen> {
  List<JobSummary> _jobs = [];
  int _total = 0;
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
      final (jobs, total, _) = await ref
          .read(sahayiRepositoryProvider)
          .postedJobs(limit: 6);
      if (mounted) {
        setState(() {
          _jobs = jobs;
          _total = total;
        });
      }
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
          'Good work starts here',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        const Text(
          'Post a one-time job or set up a recurring schedule. You remain in control of each occurrence.',
        ),
        const SizedBox(height: 20),
        Row(
          children: [
            Expanded(
              child: _MetricCard(
                label: 'Jobs posted',
                value: _loading ? '—' : '$_total',
                icon: Icons.work_outline,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _MetricCard(
                label: 'Published',
                value: _loading
                    ? '—'
                    : '${_jobs.where((job) => job.status == 'PUBLISHED').length}',
                icon: Icons.campaign_outlined,
              ),
            ),
          ],
        ),
        const SizedBox(height: 24),
        Row(
          children: [
            Expanded(
              child: Text(
                'Recent jobs',
                style: Theme.of(context).textTheme.titleLarge,
              ),
            ),
            IconButton(
              tooltip: 'Refresh jobs',
              onPressed: _load,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        if (_error != null) ...[
          ErrorBanner(_error!),
          const SizedBox(height: 12),
        ],
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_jobs.isEmpty)
          const EmptyPanel(
            title: 'No jobs yet',
            message: 'Your posts and their current status will appear here.',
            icon: Icons.add_business_outlined,
          )
        else
          ..._jobs.map(
            (job) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _JobSummaryCard(job: job),
            ),
          ),
      ],
    ),
  );
}

class PosterJobsScreen extends ConsumerStatefulWidget {
  const PosterJobsScreen({super.key});

  @override
  ConsumerState<PosterJobsScreen> createState() => _PosterJobsScreenState();
}

class _PosterJobsScreenState extends ConsumerState<PosterJobsScreen> {
  List<JobSummary> _jobs = [];
  int _page = 1;
  int _total = 0;
  bool _loading = true;
  String? _error;
  static const _limit = 20;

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
      final (jobs, total, _) = await ref
          .read(sahayiRepositoryProvider)
          .postedJobs(page: targetPage, limit: _limit);
      if (mounted) {
        setState(() {
          _page = targetPage;
          _jobs = jobs;
          _total = total;
        });
      }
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
        Text('My jobs', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 14),
        if (_error != null) ErrorBanner(_error!),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_jobs.isEmpty)
          const EmptyPanel(
            title: 'No jobs posted',
            message: 'Create a job to connect with local employees.',
            icon: Icons.work_outline,
          )
        else
          ..._jobs.map(
            (job) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _JobSummaryCard(job: job),
            ),
          ),
        if (_total > _limit)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Page $_page · $_total jobs'),
              Row(
                children: [
                  IconButton(
                    onPressed: _page > 1 && !_loading
                        ? () => _load(page: _page - 1)
                        : null,
                    icon: const Icon(Icons.chevron_left),
                  ),
                  IconButton(
                    onPressed: _page * _limit < _total && !_loading
                        ? () => _load(page: _page + 1)
                        : null,
                    icon: const Icon(Icons.chevron_right),
                  ),
                ],
              ),
            ],
          ),
      ],
    ),
  );
}

class CreateJobScreen extends ConsumerStatefulWidget {
  const CreateJobScreen({super.key});

  @override
  ConsumerState<CreateJobScreen> createState() => _CreateJobScreenState();
}

class _CreateJobScreenState extends ConsumerState<CreateJobScreen> {
  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _employees = TextEditingController(text: '1');
  final _address = TextEditingController();
  final _areaName = TextEditingController();
  final _latitude = TextEditingController();
  final _longitude = TextEditingController();
  final _duration = TextEditingController(text: '60');
  final _interval = TextEditingController(text: '1');
  final _startTime = TextEditingController(text: '09:00');
  final _endTime = TextEditingController(text: '17:00');
  final _timeZone = TextEditingController(text: 'UTC');
  final _endDate = TextEditingController();
  List<Category> _categories = [];
  String _categoryId = '';
  String _jobType = 'one_time';
  String _frequency = 'weekly';
  DateTime? _startAt;
  DateTime? _startsOn;
  final Set<int> _daysOfWeek = {DateTime.now().weekday % 7};
  bool _loadingCategories = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadCategories();
  }

  @override
  void dispose() {
    for (final controller in [
      _title,
      _description,
      _employees,
      _address,
      _areaName,
      _latitude,
      _longitude,
      _duration,
      _interval,
      _startTime,
      _endTime,
      _timeZone,
      _endDate,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final categories = await ref.read(sahayiRepositoryProvider).categories();
      if (mounted) {
        setState(() {
          _categories = categories;
          _categoryId = categories.isEmpty ? '' : categories.first.id;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _loadingCategories = false);
    }
  }

  Future<void> _pickStart() async {
    final today = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _startAt ?? today.add(const Duration(days: 1)),
      firstDate: today,
      lastDate: DateTime(today.year + 5),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_startAt ?? today),
    );
    if (time == null || !mounted) return;
    setState(
      () => _startAt = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      ),
    );
  }

  Future<void> _pickStartsOn() async {
    final today = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _startsOn ?? today,
      firstDate: today,
      lastDate: DateTime(today.year + 5),
    );
    if (date != null && mounted) setState(() => _startsOn = date);
  }

  Future<void> _pickEndsOn() async {
    final today = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _endDate.text.isEmpty
          ? (_startsOn ?? today)
          : DateTime.parse(_endDate.text),
      firstDate: _startsOn ?? today,
      lastDate: DateTime(today.year + 5),
    );
    if (date != null && mounted) {
      setState(() => _endDate.text = _dateOnly(date));
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final employeeCount = int.tryParse(_employees.text);
    if (employeeCount == null || employeeCount < 1 || employeeCount > 100) {
      setState(() => _error = 'Choose between 1 and 100 employees.');
      return;
    }
    if (_jobType == 'one_time' &&
        (_startAt == null || !_startAt!.isAfter(DateTime.now()))) {
      setState(() => _error = 'Choose a future start date and time.');
      return;
    }
    if (_jobType != 'one_time' &&
        (_startsOn == null ||
            _timeOfDayMinutes(_endTime.text) <=
                _timeOfDayMinutes(_startTime.text))) {
      setState(
        () => _error = 'Choose a start date and an end time after start.',
      );
      return;
    }
    if (_jobType == 'periodic' &&
        _frequency == 'weekly' &&
        _daysOfWeek.isEmpty) {
      setState(() => _error = 'Choose at least one weekday.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = <String, dynamic>{
        'title': _title.text.trim(),
        'categoryId': _categoryId,
        'description': _description.text.trim(),
        'requiredEmployees': employeeCount,
        'location': {
          'latitude': double.parse(_latitude.text),
          'longitude': double.parse(_longitude.text),
        },
        'address': _address.text.trim(),
        'areaName': _areaName.text.trim().isEmpty
            ? null
            : _areaName.text.trim(),
        'jobType': _jobType,
        if (_jobType == 'one_time') ...{
          'startAt': _isoWithOffset(_startAt!),
          'endAt': _isoWithOffset(
            _startAt!.add(Duration(minutes: int.parse(_duration.text))),
          ),
        },
        if (_jobType != 'one_time')
          'recurrence': {
            'frequency': _jobType == 'daily' ? 'daily' : _frequency,
            'intervalCount': int.parse(_interval.text),
            'startsOn': _dateOnly(_startsOn!),
            'endsOn': _endDate.text.isEmpty ? null : _endDate.text,
            'startTime': _startTime.text,
            'endTime': _endTime.text,
            'timeZone': _timeZone.text.trim(),
            if (_frequency == 'weekly' && _jobType == 'periodic')
              'daysOfWeek': _daysOfWeek.toList()..sort(),
          },
      };
      final response = await ref.read(sahayiRepositoryProvider).createJob(body);
      final jobId = response['jobId'];
      if (jobId is! String || !mounted) {
        throw const FormatException('Job creation response was invalid');
      }
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => JobDetailsScreen(jobId: jobId, isPoster: true),
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = friendlyError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Post a job')),
    body: PagePadding(
      child: Form(
        key: _formKey,
        child: ListView(
          children: [
            Text(
              'Describe the work',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            const Text('Each recurring date is a separate occurrence.'),
            const SizedBox(height: 16),
            if (_error != null) ...[
              ErrorBanner(_error!),
              const SizedBox(height: 12),
            ],
            TextFormField(
              controller: _title,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'Job title'),
              validator: _required,
            ),
            const SizedBox(height: 12),
            if (_loadingCategories)
              const LinearProgressIndicator()
            else if (_categories.isEmpty)
              OutlinedButton(
                onPressed: _loadCategories,
                child: const Text('Load job categories'),
              )
            else
              DropdownButtonFormField<String>(
                initialValue: _categoryId,
                decoration: const InputDecoration(labelText: 'Category'),
                items: _categories
                    .map(
                      (category) => DropdownMenuItem(
                        value: category.id,
                        child: Text(category.name),
                      ),
                    )
                    .toList(),
                onChanged: (value) => setState(() => _categoryId = value ?? ''),
              ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _description,
              maxLength: 10000,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(
                labelText: 'Description and instructions',
                alignLabelWithHint: true,
              ),
              validator: _required,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _employees,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Employees required',
              ),
              validator: (value) {
                final count = int.tryParse(value ?? '');
                return count == null || count < 1 || count > 100
                    ? 'Enter a number from 1 to 100'
                    : null;
              },
            ),
            const SizedBox(height: 20),
            Text(
              'Work location',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            const Text(
              'The API requires coordinates and a street address. Public discovery shows only your general area.',
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _address,
              maxLength: 500,
              decoration: const InputDecoration(
                labelText: 'Exact street address',
              ),
              validator: _required,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _areaName,
              maxLength: 160,
              decoration: const InputDecoration(
                labelText: 'General area (shown publicly)',
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    controller: _latitude,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                      signed: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Latitude'),
                    validator: (value) => _coordinate(value, latitude: true),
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
                    decoration: const InputDecoration(labelText: 'Longitude'),
                    validator: (value) => _coordinate(value, latitude: false),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),
            Text('Schedule', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _jobType,
              decoration: const InputDecoration(labelText: 'Schedule type'),
              items: const [
                DropdownMenuItem(value: 'one_time', child: Text('One-time')),
                DropdownMenuItem(value: 'daily', child: Text('Daily')),
                DropdownMenuItem(
                  value: 'periodic',
                  child: Text('Weekly or monthly'),
                ),
              ],
              onChanged: (value) =>
                  setState(() => _jobType = value ?? 'one_time'),
            ),
            const SizedBox(height: 12),
            if (_jobType == 'one_time') ...[
              OutlinedButton.icon(
                onPressed: _pickStart,
                icon: const Icon(Icons.calendar_month),
                label: Text(
                  _startAt == null
                      ? 'Choose start date and time'
                      : DateFormat.yMMMd().add_jm().format(_startAt!),
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _duration,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Estimated duration in minutes',
                ),
                validator: (value) {
                  final duration = int.tryParse(value ?? '');
                  return duration == null || duration < 1 || duration > 1440
                      ? 'Enter between 1 and 1440 minutes'
                      : null;
                },
              ),
              const SizedBox(height: 8),
              const Text(
                'Times are sent with your device’s current UTC offset. No map service is configured.',
              ),
            ] else ...[
              if (_jobType == 'periodic')
                DropdownButtonFormField<String>(
                  initialValue: _frequency,
                  decoration: const InputDecoration(
                    labelText: 'Repeat pattern',
                  ),
                  items: const [
                    DropdownMenuItem(value: 'weekly', child: Text('Weekly')),
                    DropdownMenuItem(value: 'monthly', child: Text('Monthly')),
                  ],
                  onChanged: (value) =>
                      setState(() => _frequency = value ?? 'weekly'),
                ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _pickStartsOn,
                icon: const Icon(Icons.event_available),
                label: Text(
                  _startsOn == null
                      ? 'Choose first date'
                      : 'Starts ${_dateOnly(_startsOn!)}',
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _pickEndsOn,
                icon: const Icon(Icons.event_busy),
                label: Text(
                  _endDate.text.isEmpty
                      ? 'Choose optional end date'
                      : 'Ends ${_endDate.text}',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _startTime,
                      keyboardType: TextInputType.datetime,
                      decoration: const InputDecoration(
                        labelText: 'Start (HH:mm)',
                      ),
                      validator: _timeValidator,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _endTime,
                      keyboardType: TextInputType.datetime,
                      decoration: const InputDecoration(
                        labelText: 'End (HH:mm)',
                      ),
                      validator: _timeValidator,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _interval,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Repeat every (interval)',
                ),
                validator: (value) {
                  final interval = int.tryParse(value ?? '');
                  return interval == null || interval < 1 || interval > 30
                      ? 'Enter between 1 and 30'
                      : null;
                },
              ),
              const SizedBox(height: 12),
              if (_jobType == 'periodic' && _frequency == 'weekly') ...[
                Text(
                  'Days of the week',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Wrap(
                  spacing: 6,
                  children:
                      const ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
                          .asMap()
                          .entries
                          .map(
                            (entry) => FilterChip(
                              label: Text(entry.value),
                              selected: _daysOfWeek.contains(entry.key),
                              onSelected: (selected) => setState(() {
                                if (selected) {
                                  _daysOfWeek.add(entry.key);
                                } else {
                                  _daysOfWeek.remove(entry.key);
                                }
                              }),
                            ),
                          )
                          .toList(),
                ),
              ],
              TextFormField(
                controller: _timeZone,
                decoration: const InputDecoration(
                  labelText: 'IANA time zone',
                  helperText: 'For example: Asia/Kolkata or America/Chicago',
                ),
                validator: _required,
              ),
            ],
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy || _loadingCategories || _categories.isEmpty
                  ? null
                  : _submit,
              child: Text(_busy ? 'Publishing…' : 'Publish job'),
            ),
          ],
        ),
      ),
    ),
  );
}

class _JobSummaryCard extends StatelessWidget {
  const _JobSummaryCard({required this.job});

  final JobSummary job;

  @override
  Widget build(BuildContext context) => Card(
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: CircleAvatar(
        child: Text(job.category.name.characters.first.toUpperCase()),
      ),
      title: Text(job.title, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        '${job.category.name} · ${job.jobType.replaceAll('_', ' ')} · ${DateFormat.yMMMd().format(job.createdAt.toLocal())}',
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => JobDetailsScreen(jobId: job.id, isPoster: true),
        ),
      ),
    ),
  );
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: Theme.of(context).colorScheme.primary),
          const SizedBox(height: 12),
          Text(label),
          const SizedBox(height: 4),
          Text(value, style: Theme.of(context).textTheme.headlineSmall),
        ],
      ),
    ),
  );
}

String? _required(String? value) =>
    value == null || value.trim().isEmpty ? 'This field is required' : null;

String? _coordinate(String? value, {required bool latitude}) {
  final number = double.tryParse(value ?? '');
  final minimum = latitude ? -90 : -180;
  final maximum = latitude ? 90 : 180;
  return number == null || number < minimum || number > maximum
      ? 'Enter a valid ${latitude ? 'latitude' : 'longitude'}'
      : null;
}

String? _timeValidator(String? value) =>
    value != null &&
        RegExp(r'^(?:[01][0-9]|2[0-3]):[0-5][0-9]$').hasMatch(value)
    ? null
    : 'Use 24-hour HH:mm';

int _timeOfDayMinutes(String value) {
  final parts = value.split(':');
  if (parts.length != 2) return -1;
  final hour = int.tryParse(parts[0]);
  final minute = int.tryParse(parts[1]);
  if (hour == null || minute == null) return -1;
  return hour * 60 + minute;
}

String _dateOnly(DateTime value) =>
    '${value.year.toString().padLeft(4, '0')}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';

String _isoWithOffset(DateTime value) {
  final offset = value.timeZoneOffset;
  final sign = offset.isNegative ? '-' : '+';
  final absolute = offset.abs();
  final hours = absolute.inHours.toString().padLeft(2, '0');
  final minutes = (absolute.inMinutes % 60).toString().padLeft(2, '0');
  final date = DateFormat("yyyy-MM-dd'T'HH:mm:ss").format(value);
  return '$date$sign$hours:$minutes';
}
