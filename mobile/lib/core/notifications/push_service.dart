import 'dart:async';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/config/app_config.dart';
import '../../data/sahayi_repository.dart';

@pragma('vm:entry-point')
Future<void> sahayiFirebaseBackgroundHandler(RemoteMessage message) async {
  if (AppConfig.hasFirebaseOptions && Firebase.apps.isEmpty) {
    await Firebase.initializeApp(options: _firebaseOptions);
  }
}

class PushService {
  PushService._();

  static const _channel = AndroidNotificationChannel(
    'sahayi_updates',
    'Sahayi updates',
    description: 'Updates about your jobs and assignments',
    importance: Importance.high,
  );

  static const _deviceIdKey = 'sahayi.device.id';
  static const _secureStorage = FlutterSecureStorage();
  static final _localNotifications = FlutterLocalNotificationsPlugin();
  static final _tapController =
      StreamController<Map<String, String>>.broadcast();
  static bool _ready = false;
  static Map<String, String>? _pendingTap;

  static bool get isReady => _ready;
  static Stream<Map<String, String>> get tapEvents => _tapController.stream;

  static Map<String, String>? takePendingTap() {
    final pending = _pendingTap;
    _pendingTap = null;
    return pending;
  }

  static Future<bool> initialize() async {
    if (!AppConfig.hasFirebaseOptions) return false;
    await Firebase.initializeApp(options: _firebaseOptions);
    FirebaseMessaging.onBackgroundMessage(sahayiFirebaseBackgroundHandler);
    await _localNotifications.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
      onDidReceiveNotificationResponse: (response) {
        _publishTap(response.payload);
      },
    );
    await _localNotifications
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.createNotificationChannel(_channel);
    FirebaseMessaging.onMessage.listen(_showForegroundNotification);
    FirebaseMessaging.onMessageOpenedApp.listen(
      (message) => _publishTap(jsonEncode(message.data)),
    );
    final initialMessage = await FirebaseMessaging.instance.getInitialMessage();
    if (initialMessage != null) {
      _publishTap(jsonEncode(initialMessage.data));
    }
    _ready = true;
    return true;
  }

  static Future<void> registerDevice(SahayiRepository repository) async {
    if (!_ready) return;
    final permission = await FirebaseMessaging.instance.requestPermission(
      provisional: false,
    );
    if (permission.authorizationStatus != AuthorizationStatus.authorized) {
      return;
    }
    await _localNotifications
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.requestNotificationsPermission();
    // The backend needs FCM tokens; the newer registration API returns an installation ID.
    // ignore: deprecated_member_use
    final token = await FirebaseMessaging.instance.getToken();
    if (token == null || token.trim().isEmpty) return;
    final package = await PackageInfo.fromPlatform();
    final result = await repository.registerDevice(
      deviceToken: token,
      appVersion: package.version,
    );
    final device = result['device'];
    if (device is! Map || device['id'] is! String) {
      throw const FormatException('Device registration response was invalid');
    }
    await _secureStorage.write(
      key: _deviceIdKey,
      value: device['id'] as String,
    );
  }

  static StreamSubscription<String> onTokenRefresh(
    Future<void> Function(String token) register,
  ) {
    // ignore: deprecated_member_use
    return FirebaseMessaging.instance.onTokenRefresh.listen(register);
  }

  static Future<void> unregisterDevice(SahayiRepository repository) async {
    final deviceId = await _secureStorage.read(key: _deviceIdKey);
    if (deviceId != null) {
      await repository.deactivateDevice(deviceId);
      await _secureStorage.delete(key: _deviceIdKey);
    }
    if (_ready) {
      // ignore: deprecated_member_use
      await FirebaseMessaging.instance.deleteToken();
    }
  }

  static Future<void> _showForegroundNotification(RemoteMessage message) async {
    final notification = message.notification;
    final title = notification?.title ?? 'Sahayi update';
    final body = notification?.body ?? 'Open Sahayi to see the latest update.';
    await _localNotifications.show(
      id: message.messageId?.hashCode ?? DateTime.now().millisecondsSinceEpoch,
      title: title,
      body: body,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          _channel.id,
          _channel.name,
          channelDescription: _channel.description,
          importance: Importance.high,
          priority: Priority.high,
          icon: '@mipmap/ic_launcher',
        ),
      ),
      payload: jsonEncode(message.data),
    );
  }

  static void _publishTap(String? payload) {
    if (payload == null || payload.isEmpty) return;
    try {
      final decoded = jsonDecode(payload);
      if (decoded is Map) {
        final data = decoded.map((key, value) => MapEntry('$key', '$value'));
        _pendingTap = data;
        _tapController.add(data);
      }
    } on FormatException {
      return;
    }
  }
}

const _firebaseOptions = FirebaseOptions(
  apiKey: AppConfig.firebaseApiKey,
  appId: AppConfig.firebaseAppId,
  messagingSenderId: AppConfig.firebaseMessagingSenderId,
  projectId: AppConfig.firebaseProjectId,
  storageBucket: AppConfig.firebaseStorageBucket,
);
