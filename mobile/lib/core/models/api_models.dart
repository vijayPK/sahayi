import '../errors/api_exception.dart';

class SessionTokens {
  const SessionTokens({required this.accessToken, required this.refreshToken});

  final String accessToken;
  final String refreshToken;

  factory SessionTokens.fromJson(Map<String, dynamic> json) => SessionTokens(
    accessToken: requiredString(json, 'accessToken'),
    refreshToken: requiredString(json, 'refreshToken'),
  );

  Map<String, dynamic> toJson() => {
    'accessToken': accessToken,
    'refreshToken': refreshToken,
  };
}

class UserProfile {
  const UserProfile({
    required this.id,
    required this.fullName,
    required this.email,
    required this.mobileNumber,
    required this.emailVerified,
    required this.mobileVerified,
    required this.active,
    required this.roles,
    required this.employeeCategories,
    this.placeName,
    this.profileImagePath,
    this.activeRole,
    this.availabilityStatus,
    this.location,
  });

  final String id;
  final String fullName;
  final String email;
  final String mobileNumber;
  final bool emailVerified;
  final bool mobileVerified;
  final bool active;
  final String? placeName;
  final String? profileImagePath;
  final String? activeRole;
  final List<String> roles;
  final List<String> employeeCategories;
  final String? availabilityStatus;
  final GeoPoint? location;

  factory UserProfile.fromJson(Map<String, dynamic> json) => UserProfile(
    id: requiredString(json, 'id'),
    fullName: requiredString(json, 'fullName'),
    email: requiredString(json, 'email'),
    mobileNumber: requiredString(json, 'mobileNumber'),
    emailVerified: json['emailVerified'] == true,
    mobileVerified: json['mobileVerified'] == true,
    active: json['active'] == true,
    placeName: json['placeName'] as String?,
    profileImagePath: json['profileImagePath'] as String?,
    activeRole: json['activeRole'] as String?,
    roles: _stringList(json['roles']),
    employeeCategories: _stringList(json['employeeCategories']),
    availabilityStatus: json['availabilityStatus'] as String?,
    location: json['location'] == null
        ? null
        : GeoPoint.fromJson(jsonMap(json['location'], label: 'Location')),
  );

  UserProfile copyWith({String? activeRole}) => UserProfile(
    id: id,
    fullName: fullName,
    email: email,
    mobileNumber: mobileNumber,
    emailVerified: emailVerified,
    mobileVerified: mobileVerified,
    active: active,
    placeName: placeName,
    profileImagePath: profileImagePath,
    activeRole: activeRole ?? this.activeRole,
    roles: roles,
    employeeCategories: employeeCategories,
    availabilityStatus: availabilityStatus,
    location: location,
  );
}

class GeoPoint {
  const GeoPoint({required this.latitude, required this.longitude});

  final double latitude;
  final double longitude;

  factory GeoPoint.fromJson(Map<String, dynamic> json) => GeoPoint(
    latitude: _number(json['latitude'], 'latitude'),
    longitude: _number(json['longitude'], 'longitude'),
  );
}

class Category {
  const Category({required this.id, required this.name});

  final String id;
  final String name;

  factory Category.fromJson(Map<String, dynamic> json) => Category(
    id: requiredString(json, 'id'),
    name: requiredString(json, 'name'),
  );
}

class JobSummary {
  const JobSummary({
    required this.id,
    required this.title,
    required this.category,
    required this.jobType,
    required this.status,
    required this.requiredEmployees,
    required this.createdAt,
  });

  final String id;
  final String title;
  final Category category;
  final String jobType;
  final String status;
  final int requiredEmployees;
  final DateTime createdAt;

  factory JobSummary.fromJson(Map<String, dynamic> json) => JobSummary(
    id: requiredString(json, 'id'),
    title: requiredString(json, 'title'),
    category: Category.fromJson(jsonMap(json['category'])),
    jobType: requiredString(json, 'jobType'),
    status: requiredString(json, 'status'),
    requiredEmployees: _integer(json['requiredEmployees']),
    createdAt: DateTime.parse(requiredString(json, 'createdAt')),
  );
}

class Occurrence {
  const Occurrence({
    required this.id,
    required this.scheduledStart,
    required this.scheduledEnd,
    required this.status,
    required this.requiredEmployees,
    required this.availablePositions,
    this.acceptedEmployees,
  });

  final String id;
  final DateTime scheduledStart;
  final DateTime scheduledEnd;
  final String status;
  final int requiredEmployees;
  final int availablePositions;
  final int? acceptedEmployees;

  factory Occurrence.fromJson(Map<String, dynamic> json) => Occurrence(
    id: requiredString(json, 'id'),
    scheduledStart: DateTime.parse(requiredString(json, 'scheduledStart')),
    scheduledEnd: DateTime.parse(requiredString(json, 'scheduledEnd')),
    status: requiredString(json, 'status'),
    requiredEmployees: _integer(json['requiredEmployees']),
    availablePositions: _integer(json['availablePositions']),
    acceptedEmployees: json['acceptedEmployees'] == null
        ? null
        : _integer(json['acceptedEmployees']),
  );
}

class Contact {
  const Contact({
    required this.fullName,
    required this.email,
    required this.mobileNumber,
  });

  final String fullName;
  final String email;
  final String mobileNumber;

  factory Contact.fromJson(Map<String, dynamic> json) => Contact(
    fullName: requiredString(json, 'fullName'),
    email: requiredString(json, 'email'),
    mobileNumber: requiredString(json, 'mobileNumber'),
  );
}

class JobDetails {
  const JobDetails({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.jobType,
    required this.status,
    required this.requiredEmployees,
    required this.createdAt,
    required this.occurrences,
    this.address,
    this.areaName,
    this.location,
    this.acceptedEmployees = const [],
    this.posterContact,
  });

  final String id;
  final String title;
  final String description;
  final Category category;
  final String jobType;
  final String status;
  final int requiredEmployees;
  final DateTime createdAt;
  final String? address;
  final String? areaName;
  final GeoPoint? location;
  final List<Occurrence> occurrences;
  final List<Contact> acceptedEmployees;
  final Contact? posterContact;

  factory JobDetails.fromJson(Map<String, dynamic> json) => JobDetails(
    id: requiredString(json, 'id'),
    title: requiredString(json, 'title'),
    description: requiredString(json, 'description'),
    category: Category.fromJson(jsonMap(json['category'])),
    jobType: requiredString(json, 'jobType'),
    status: requiredString(json, 'status'),
    requiredEmployees: _integer(json['requiredEmployees']),
    createdAt: DateTime.parse(requiredString(json, 'createdAt')),
    address: json['address'] as String?,
    areaName: json['areaName'] as String?,
    location: json['location'] == null
        ? null
        : GeoPoint.fromJson(jsonMap(json['location'])),
    occurrences: _objectList(
      json['occurrences'],
    ).map(Occurrence.fromJson).toList(),
    acceptedEmployees: _objectList(
      json['acceptedEmployees'],
    ).map(Contact.fromJson).toList(),
    posterContact: json['posterContact'] == null
        ? null
        : Contact.fromJson(jsonMap(json['posterContact'])),
  );
}

class DiscoveryJob {
  const DiscoveryJob({
    required this.id,
    required this.occurrenceId,
    required this.title,
    required this.description,
    required this.category,
    required this.distanceKm,
    required this.scheduledStart,
    required this.scheduledEnd,
    required this.durationMinutes,
    required this.requiredEmployees,
    required this.acceptedEmployees,
    required this.availablePositions,
    required this.jobType,
    required this.timeZone,
    this.areaName,
  });

  final String id;
  final String occurrenceId;
  final String title;
  final String description;
  final Category category;
  final String? areaName;
  final double distanceKm;
  final DateTime scheduledStart;
  final DateTime scheduledEnd;
  final int durationMinutes;
  final int requiredEmployees;
  final int acceptedEmployees;
  final int availablePositions;
  final String jobType;
  final String timeZone;

  factory DiscoveryJob.fromJson(Map<String, dynamic> json) => DiscoveryJob(
    id: requiredString(json, 'id'),
    occurrenceId: requiredString(json, 'occurrenceId'),
    title: requiredString(json, 'title'),
    description: requiredString(json, 'description'),
    category: Category.fromJson(jsonMap(json['category'])),
    areaName: json['areaName'] as String?,
    distanceKm: _number(json['distanceKm'], 'distanceKm'),
    scheduledStart: DateTime.parse(requiredString(json, 'scheduledStart')),
    scheduledEnd: DateTime.parse(requiredString(json, 'scheduledEnd')),
    durationMinutes: _integer(json['durationMinutes']),
    requiredEmployees: _integer(json['requiredEmployees']),
    acceptedEmployees: _integer(json['acceptedEmployees']),
    availablePositions: _integer(json['availablePositions']),
    jobType: requiredString(json, 'jobType'),
    timeZone: requiredString(json, 'timeZone'),
  );
}

class DiscoveryPage {
  const DiscoveryPage({required this.jobs, required this.hasMore});

  final List<DiscoveryJob> jobs;
  final bool hasMore;
}

class Assignment {
  const Assignment({
    required this.assignmentId,
    required this.status,
    required this.acceptedAt,
    required this.occurrence,
    required this.job,
    required this.withdrawalEligible,
    this.withdrawnAt,
    this.withdrawalReason,
    this.posterConfirmed = false,
    this.employeeConfirmations = 0,
    this.completed = false,
  });

  final String assignmentId;
  final String status;
  final DateTime acceptedAt;
  final Occurrence occurrence;
  final AssignmentJob job;
  final bool withdrawalEligible;
  final DateTime? withdrawnAt;
  final String? withdrawalReason;
  final bool posterConfirmed;
  final int employeeConfirmations;
  final bool completed;

  factory Assignment.fromJson(Map<String, dynamic> json) {
    final occurrenceJson = jsonMap(json['occurrence']);
    final jobJson = jsonMap(json['job']);
    final completionJson = occurrenceJson['completion'] == null
        ? const <String, dynamic>{}
        : jsonMap(occurrenceJson['completion']);
    return Assignment(
      assignmentId: requiredString(json, 'assignmentId'),
      status: requiredString(json, 'status'),
      acceptedAt: DateTime.parse(requiredString(json, 'acceptedAt')),
      occurrence: Occurrence.fromJson(occurrenceJson),
      job: AssignmentJob(
        id: requiredString(jobJson, 'id'),
        title: requiredString(jobJson, 'title'),
        description: requiredString(jobJson, 'description'),
        category: Category.fromJson(jsonMap(jobJson['category'])),
        address: jobJson['address'] as String?,
        areaName: jobJson['areaName'] as String?,
        jobType: requiredString(jobJson, 'jobType'),
        status: requiredString(jobJson, 'status'),
      ),
      withdrawalEligible: jsonMap(json['withdrawal'])['eligible'] == true,
      withdrawnAt: _optionalDate(jsonMap(json['withdrawal'])['withdrawnAt']),
      withdrawalReason: jsonMap(json['withdrawal'])['reason'] as String?,
      posterConfirmed: completionJson['posterConfirmed'] == true,
      employeeConfirmations: completionJson['employeeConfirmations'] == null
          ? 0
          : _integer(completionJson['employeeConfirmations']),
      completed: completionJson['completed'] == true,
    );
  }
}

class AssignmentJob {
  const AssignmentJob({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.jobType,
    required this.status,
    this.address,
    this.areaName,
  });

  final String id;
  final String title;
  final String description;
  final Category category;
  final String jobType;
  final String status;
  final String? address;
  final String? areaName;
}

class NotificationItem {
  const NotificationItem({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.createdAt,
    this.referenceType,
    this.referenceId,
    this.occurrenceId,
    this.readAt,
  });

  final String id;
  final String type;
  final String title;
  final String body;
  final DateTime createdAt;
  final String? referenceType;
  final String? referenceId;
  final String? occurrenceId;
  final DateTime? readAt;

  factory NotificationItem.fromJson(Map<String, dynamic> json) =>
      NotificationItem(
        id: requiredString(json, 'id'),
        type: requiredString(json, 'type'),
        title: requiredString(json, 'title'),
        body: requiredString(json, 'body'),
        createdAt: DateTime.parse(requiredString(json, 'createdAt')),
        referenceType: json['referenceType'] as String?,
        referenceId: json['referenceId'] as String?,
        occurrenceId: json['occurrenceId'] as String?,
        readAt: _optionalDate(json['readAt']),
      );
}

class CompletionStatus {
  const CompletionStatus({
    required this.jobId,
    required this.occurrenceId,
    required this.jobStatus,
    required this.occurrenceStatus,
    required this.posterConfirmed,
    required this.assignedEmployees,
    required this.confirmedEmployees,
    required this.completed,
  });

  final String jobId;
  final String occurrenceId;
  final String jobStatus;
  final String occurrenceStatus;
  final bool posterConfirmed;
  final int assignedEmployees;
  final int confirmedEmployees;
  final bool completed;

  factory CompletionStatus.fromJson(Map<String, dynamic> json) =>
      CompletionStatus(
        jobId: requiredString(json, 'jobId'),
        occurrenceId: requiredString(json, 'occurrenceId'),
        jobStatus: requiredString(json, 'jobStatus'),
        occurrenceStatus: requiredString(json, 'occurrenceStatus'),
        posterConfirmed: json['posterConfirmed'] == true,
        assignedEmployees: _integer(json['assignedEmployees']),
        confirmedEmployees: _integer(json['confirmedEmployees']),
        completed: json['completed'] == true,
      );
}

DateTime? _optionalDate(Object? value) =>
    value is String ? DateTime.tryParse(value) : null;

int _integer(Object? value) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  throw const FormatException('Response contained an invalid integer');
}

double _number(Object? value, String label) {
  if (value is num) return value.toDouble();
  throw FormatException('Response field "$label" was not numeric');
}

List<String> _stringList(Object? value) {
  if (value is! List) return const [];
  return value.whereType<String>().toList();
}

List<Map<String, dynamic>> _objectList(Object? value) {
  if (value == null) return const [];
  if (value is! List) {
    throw const FormatException('Response contained an invalid list');
  }
  return value.map((item) => jsonMap(item)).toList();
}
