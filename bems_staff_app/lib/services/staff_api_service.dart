import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import '../models/staff_models.dart';
import 'staff_storage_service.dart';

class StaffApiService {
  static Future<StaffUser> fetchMyProfile(StaffUser user) async {
    try {
      final response = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/staff/me'),
          headers: _headers(token: user.token, employeeId: user.id),
        ),
      );
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (data['user'] is Map<String, dynamic>) {
          final profileMap = Map<String, dynamic>.from(data['user'] as Map);
          if (profileMap['token'] == null || (profileMap['token'] as String).isEmpty) {
            profileMap['token'] = user.token;
          }
          final refreshed = StaffUser.fromJson(profileMap);
          // Persist fresh profile in local storage
          await StaffStorageService.saveUser(refreshed);
          return refreshed;
        }
      }
    } catch (e) {
      debugPrint('Failed to refresh profile from /api/staff/me: $e');
    }
    return user;
  }

  static Future<Map<String, dynamic>> getOwnWallet(StaffUser user) async {
    final response = await _executeWithFailover((host) => http.get(Uri.parse('$host/api/wallet/me'), headers: _headers(token: user.token)));
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode != 200) throw Exception(data['error'] ?? 'Wallet unavailable.');
    return data;
  }

  static Future<Map<String, dynamic>> walletRequest(StaffUser user, String path, Map<String, dynamic> body) async {
    final response = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/wallet/$path'),
        headers: _headers(token: user.token),
        body: jsonEncode(body),
      ),
    );
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode != 200) throw Exception(data['error'] ?? 'Wallet operation failed. Refresh status before retrying.');
    return data;
  }

  static Future<List<dynamic>> walletBanks(StaffUser user) async {
    final response = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/wallet/banks'),
        headers: _headers(token: user.token),
      ),
    );
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode != 200) throw Exception(data['error'] ?? 'Bank list unavailable.');
    return data['banks'] as List<dynamic>;
  }

  static Future<Map<String, dynamic>> resolveBankAccount(StaffUser user, {required String accountNumber, required String bankCode}) async {
    final response = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/wallet/banks/resolve?accountNumber=${Uri.encodeComponent(accountNumber)}&bankCode=${Uri.encodeComponent(bankCode)}'),
        headers: _headers(token: user.token),
      ),
    );
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode != 200) throw Exception(data['error'] ?? 'Could not resolve account details.');
    return data;
  }

  static const String primaryBaseUrl = 'https://api.bemserp.work';
  static const String fallbackBaseUrl = 'https://pink-horse-318730.hostingersite.com';
  static String _activeBaseUrl = primaryBaseUrl;

  static const String appVersion = '1.3.8';
  static const String appId = 'STAFF_APP';

  /// Resolves any relative URL or path against the current web origin or primary host
  static String resolveUrl(String pathOrUrl) {
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return pathOrUrl;
    }
    String origin;
    if (kIsWeb) {
      try {
        origin = Uri.base.origin;
      } catch (_) {
        origin = primaryBaseUrl;
      }
    } else {
      origin = _activeBaseUrl.isNotEmpty ? _activeBaseUrl : primaryBaseUrl;
    }
    final cleanOrigin = origin.endsWith('/') ? origin.substring(0, origin.length - 1) : origin;
    final cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : '/$pathOrUrl';
    return '$cleanOrigin$cleanPath';
  }

  // Global callbacks for app-level interception
  static void Function(Map<String, dynamic> updateInfo)? onUpgradeRequired;
  static void Function()? onSessionInvalidated;

  static String? sessionToken;

  static Map<String, String> _headers({String? token, String? employeeId}) {
    final effectiveToken = (token != null && token.isNotEmpty) ? token : sessionToken;
    return {
      'Content-Type': 'application/json',
      'x-app-id': appId,
      'x-app-version': appVersion,
      if (effectiveToken != null && effectiveToken.isNotEmpty) 'Authorization': 'Bearer $effectiveToken',
      if (employeeId != null && employeeId.isNotEmpty) 'x-employee-id': employeeId,
    };
  }

  static String get baseUrl => _activeBaseUrl;

  static List<String> get _candidateHosts {
    if (kIsWeb) {
      final origin = Uri.base.origin;
      if (origin.contains('127.0.0.1') || origin.contains('localhost')) {
        return ['http://127.0.0.1:4000'];
      }
      return [primaryBaseUrl, origin];
    }
    return [
      _activeBaseUrl,
      if (_activeBaseUrl == primaryBaseUrl) fallbackBaseUrl else primaryBaseUrl,
    ];
  }

  /// Resilient request executor with automatic edge failover on DNS/Socket errors
  static Future<http.Response> _executeWithFailover(
    Future<http.Response> Function(String host) requestFn, {
    Duration timeout = const Duration(seconds: 15),
    bool checkSession = true,
  }) async {
    dynamic lastError;
    for (final host in _candidateHosts) {
      try {
        final res = await requestFn(host).timeout(timeout);
        _activeBaseUrl = host;

        if (res.statusCode == 426) {
          try {
            final data = jsonDecode(res.body);
            onUpgradeRequired?.call(data is Map<String, dynamic> ? data : {});
          } catch (_) {
            onUpgradeRequired?.call({});
          }
        } else if (checkSession && res.statusCode == 401) {
          onSessionInvalidated?.call();
        }

        return res;
      } catch (e) {
        lastError = e;
      }
    }

    final errStr = lastError.toString();
    if (errStr.contains('SocketException') ||
        errStr.contains('Failed host lookup') ||
        errStr.contains('ClientException') ||
        errStr.contains('errno = 7')) {
      throw Exception('Unable to reach BEMS Enterprise servers. Please check your mobile data or Wi-Fi internet connection and try again.');
    }
    throw lastError is Exception
        ? lastError
        : Exception('Connection failed. Please check your internet connectivity.');
  }

  /// Verify session with backend on startup
  static Future<bool> verifySession(StaffUser user) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/auth/session'),
          headers: _headers(token: user.token, employeeId: user.id),
        ),
        timeout: const Duration(seconds: 8),
      );

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic> && data['user'] != null) {
          final returnedUser = data['user'];
          if (returnedUser['id'] == user.id || returnedUser['workEmail'] == user.email) {
            sessionToken = user.token;
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  /// Fetch fresh session user (including updated staffAppModules) from /api/auth/session
  static Future<StaffUser?> fetchFreshSessionUser(StaffUser user) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/auth/session?_t=${DateTime.now().millisecondsSinceEpoch}'),
          headers: _headers(token: user.token, employeeId: user.id),
        ),
        timeout: const Duration(seconds: 8),
      );

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic> && data['user'] is Map<String, dynamic>) {
          final returned = Map<String, dynamic>.from(data['user'] as Map);
          if (returned['id'] != user.id) return null;
          final modules = returned['staffAppModules'] is List
              ? (returned['staffAppModules'] as List).map((e) => e.toString()).toList()
              : user.staffAppModules;
          return user.copyWith(staffAppModules: modules);
        }
      }
    } catch (_) {}
    return null;
  }

  /// Check version gate status against backend
  static Future<Map<String, dynamic>?> checkVersionGate() async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/mobile/version-check?appId=$appId&version=$appVersion'),
          headers: _headers(),
        ),
        timeout: const Duration(seconds: 8),
      );

      if (res.statusCode == 200 || res.statusCode == 426) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) {
          return data;
        }
      }
    } catch (_) {}
    return null;
  }

  /// Authenticate against production Next.js backend with work credentials
  static Future<StaffUser> login({
    required String email,
    required String password,
  }) async {
    final response = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email.trim().toLowerCase(),
          'password': password,
        }),
      ),
      checkSession: false,
    );

    Map<String, dynamic> data = {};
    if (response.body.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) {
          data = decoded;
        }
      } catch (_) {
        throw Exception('Server returned an unexpected response (${response.statusCode}). Please try again.');
      }
    } else if (response.statusCode != 200) {
      throw Exception('Server is temporarily unavailable (${response.statusCode}). Please retry in a moment.');
    }

    if (response.statusCode == 200 && data['user'] != null) {
      final userMap = Map<String, dynamic>.from(data['user'] as Map);
      if (data['token'] != null) {
        final t = data['token'].toString();
        userMap['token'] = t;
        sessionToken = t;
      }
      return StaffUser.fromJson(userMap);
    }

    final errorMessage = data['error']?.toString() ??
        'Invalid work credentials. Please check your email and password.';
    throw Exception(errorMessage);
  }

  /// Upload staff passport photograph / profile picture directly to backend storage with edge failover
  static Future<String> uploadAvatar({
    required List<int> bytes,
    required String filename,
    String? employeeId,
    String? token,
  }) async {
    final cleanName = filename.isNotEmpty ? filename : 'avatar.jpg';
    final ext = cleanName.contains('.') ? cleanName.split('.').last.toLowerCase() : 'jpg';
    final mimeType = (ext == 'png')
        ? MediaType('image', 'png')
        : (ext == 'webp')
            ? MediaType('image', 'webp')
            : (ext == 'pdf')
                ? MediaType('application', 'pdf')
                : MediaType('image', 'jpeg');

    dynamic lastError;
    for (final host in _candidateHosts) {
      try {
        final uri = Uri.parse('$host/api/upload');
        final request = http.MultipartRequest('POST', uri)
          ..files.add(http.MultipartFile.fromBytes(
            'file',
            bytes,
            filename: cleanName.endsWith('.$ext') ? cleanName : '$cleanName.$ext',
            contentType: mimeType,
          ));
        if (employeeId != null && employeeId.isNotEmpty) {
          request.fields['employeeId'] = employeeId;
          request.headers['x-employee-id'] = employeeId;
        }
        final effectiveToken = (token != null && token.isNotEmpty) ? token : sessionToken;
        if (effectiveToken != null && effectiveToken.isNotEmpty) {
          request.headers['Authorization'] = 'Bearer $effectiveToken';
        }

        final streamedResponse =
            await request.send().timeout(const Duration(seconds: 25));
        final response = await http.Response.fromStream(streamedResponse);
        Map<String, dynamic> data = {};
    if (response.body.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) {
          data = decoded;
        }
      } catch (_) {
        throw Exception('Server returned an unexpected response (${response.statusCode}). Please try again.');
      }
    } else if (response.statusCode != 200) {
      throw Exception('Server is temporarily unavailable (${response.statusCode}). Please retry in a moment.');
    }

        if (response.statusCode >= 200 &&
            response.statusCode < 300 &&
            data['url'] != null) {
          _activeBaseUrl = host;
          final rawUrl = data['url'].toString();
          final cleanUrl = rawUrl.replaceFirst('https://pink-horse-318730.hostingersite.com', primaryBaseUrl);
          return cleanUrl.startsWith('http') ? cleanUrl : '$primaryBaseUrl$cleanUrl';
        }

        final err = data['error']?.toString() ?? 'Could not upload passport photo.';
        throw Exception(err);
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError is Exception
        ? lastError
        : Exception('Unable to upload photo. Please check your internet connection.');
  }

  /// Live dashboard queries returning authoritative records from PostgreSQL
  static Future<Map<String, dynamic>> fetchStaffDashboard({
    required String userEmail,
    String? employeeId,
    String? token,
  }) async {
    final headers = _headers(token: token, employeeId: employeeId);

    for (final host in _candidateHosts) {
      try {
        final now = DateTime.now().millisecondsSinceEpoch;
        final reqUri = Uri.parse('$host/api/requests?mine=1&limit=200&_t=$now');
        final disbUri = Uri.parse('$host/api/staff/disbursements?_t=$now');
        final accUri = Uri.parse('$host/api/accountability?_t=$now');

        Future<http.Response?> safeGet(Uri uri) async {
          try {
            return await http.get(uri, headers: headers).timeout(const Duration(seconds: 15));
          } catch (e) {
            debugPrint('Dashboard GET failed ($uri): $e');
            return null;
          }
        }

        final responses = await Future.wait([
          safeGet(reqUri),
          safeGet(disbUri),
          safeGet(accUri),
        ]);

        // If all 3 endpoints failed to reach this host, try the failover host
        if (responses.every((r) => r == null)) {
          continue;
        }

        List<FundRequestItem> liveRequests = [];
        final reqRes = responses[0];
        if (reqRes != null && reqRes.statusCode == 200) {
          try {
            final decoded = jsonDecode(reqRes.body);
            List<dynamic> list = [];
            if (decoded is List) {
              list = decoded;
            } else if (decoded is Map && decoded['requests'] is List) {
              list = decoded['requests'] as List<dynamic>;
            }
            for (final item in list) {
              if (item is Map) {
                try {
                  liveRequests.add(FundRequestItem.fromJson(Map<String, dynamic>.from(item)));
                } catch (e) {
                  debugPrint('Skipping malformed requisition item: $e');
                }
              }
            }
          } catch (e) {
            debugPrint('Failed decoding /api/requests: $e');
          }
        }

        List<DisbursementItem> liveDisbursements = [];
        final disbRes = responses[1];
        if (disbRes != null && disbRes.statusCode == 200) {
          try {
            final decoded = jsonDecode(disbRes.body);
            List<dynamic> list = [];
            if (decoded is Map && decoded['awaitingConfirmation'] is List) {
              list = decoded['awaitingConfirmation'] as List<dynamic>;
            } else if (decoded is List) {
              list = decoded;
            }
            for (final item in list) {
              if (item is Map) {
                try {
                  liveDisbursements.add(DisbursementItem.fromJson(Map<String, dynamic>.from(item)));
                } catch (e) {
                  debugPrint('Skipping malformed disbursement item: $e');
                }
              }
            }
          } catch (e) {
            debugPrint('Failed decoding /api/staff/disbursements: $e');
          }
        }

        List<AccountabilityCaseItem> liveCases = [];
        final accRes = responses[2];
        if (accRes != null && accRes.statusCode == 200) {
          try {
            final decoded = jsonDecode(accRes.body);
            List<dynamic> list = [];
            if (decoded is Map && decoded['cases'] is List) {
              list = decoded['cases'] as List<dynamic>;
            } else if (decoded is List) {
              list = decoded;
            }
            for (final item in list) {
              if (item is Map) {
                try {
                  liveCases.add(AccountabilityCaseItem.fromJson(Map<String, dynamic>.from(item)));
                } catch (e) {
                  debugPrint('Skipping malformed accountability case: $e');
                }
              }
            }
          } catch (e) {
            debugPrint('Failed decoding /api/accountability: $e');
          }
        }

        _activeBaseUrl = host;
        return {
          'requests': liveRequests,
          'disbursementsAwaiting': liveDisbursements,
          'accountabilityCases': liveCases,
        };
      } catch (e) {
        debugPrint('fetchStaffDashboard host $host failed: $e');
      }
    }

    return {
      'requests': <FundRequestItem>[],
      'disbursementsAwaiting': <DisbursementItem>[],
      'accountabilityCases': <AccountabilityCaseItem>[],
    };
  }

  /// Fetch active staff/supervisors for the "Senior Staff Aware" selector
  static Future<List<Map<String, dynamic>>> fetchSeniorStaffDirectory({
    String? token,
    String? employeeId,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/requests/senior-staff'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map && data['staff'] is List) {
          return List<Map<String, dynamic>>.from(data['staff']);
        }
      }
    } catch (_) {}
    return [];
  }

  /// Post a new fund request with due date, recurrence, and 3-way matching vendor
  static Future<bool> createFundRequest({
    required String title,
    String? description,
    required String justification,
    required String deliverable,
    String? seniorStaffId,
    String? seniorStaffName,
    required String category,
    required String subsidiary,
    required String department,
    required double amountNaira,
    required String urgency,
    required String neededBy,
    String? employeeId,
    String? token,
    String? dueDate,
    bool isRecurring = false,
    String? recurringInterval,
    String? vendorName,
    bool isIntercompany = false,
    List<Map<String, dynamic>>? attachments,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/requests'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'title': title,
          if (description != null && description.isNotEmpty) 'description': description,
          'justification': justification,
          'deliverable': deliverable,
          if (seniorStaffId != null && seniorStaffId.isNotEmpty) 'seniorStaffId': seniorStaffId,
          if (seniorStaffName != null && seniorStaffName.isNotEmpty) 'seniorStaffName': seniorStaffName,
          'category': category,
          'subsidiary': subsidiary,
          'department': department,
          'amountMinor': (amountNaira * 100).toInt(),
          'amountNaira': amountNaira,
          'currency': 'NGN',
          'urgency': urgency,
          'neededBy': neededBy,
          'dueDate': dueDate ?? 'Within 48 Hours',
          'isRecurring': isRecurring,
          'recurringInterval': recurringInterval,
          'vendorName': vendorName,
          'isIntercompany': isIntercompany,
          if (attachments != null && attachments.isNotEmpty) 'attachments': attachments,
        }),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) {
      return true;
    }

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not submit fund requisition.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Server error (${res.statusCode}): Could not submit requisition.');
    }
  }

  /// Personal bank disbursement confirmation by staff
  static Future<bool> confirmDisbursement({
    required String disbursementId,
    required String decision,
    String? employeeId,
    String? token,
    String? note,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/disbursements/confirm'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'disbursementId': disbursementId,
          'decision': decision,
          if (employeeId != null) 'employeeId': employeeId,
          'note': note ?? '',
        }),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not confirm receipt of funds.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Failed to record recipient payment confirmation.');
    }
  }

  /// Submit 72-Hour SLA accountability receipts & deliverables with real image or document bytes
  static Future<bool> submitRetirementEvidence({
    required String caseId,
    required String notes,
    required String receiptName,
    required List<int> fileBytes,
    String? employeeId,
    String? token,
    String contentType = 'image/jpeg',
  }) async {
    final base64String = base64Encode(fileBytes);
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/accountability/evidence'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'caseId': caseId,
          'notes': notes,
          'fileName': receiptName,
          'contentType': contentType,
          'fileBase64': base64String,
        }),
      ),
      timeout: const Duration(seconds: 25),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not upload accountability proof.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Failed to submit retirement proof.');
    }
  }

  /// Retrieve live corporate enterprise structure (active subsidiaries and departments)
  static Future<List<Map<String, dynamic>>> fetchOrganizationStructure({String? employeeId, String? token}) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/meta/structure'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );

      if (res.statusCode >= 200 && res.statusCode < 300) {
        final data = jsonDecode(res.body);
        final list = (data['organizations'] as List<dynamic>?) ?? [];
        return list.map((item) => Map<String, dynamic>.from(item as Map)).toList();
      }
    } catch (_) {}
    return [];
  }

  /// Retrieve approved vendor registry for 3-way matching
  static Future<List<Map<String, dynamic>>> fetchVendors({String? employeeId, String? token}) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/vendors'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );

      if (res.statusCode >= 200 && res.statusCode < 300) {
        final data = jsonDecode(res.body);
        final list = (data['vendors'] as List<dynamic>?) ?? [];
        return list.cast<Map<String, dynamic>>();
      }
    } catch (_) {}
    return [];
  }

  /// Fetch in-app notifications for staff member
  static Future<List<Map<String, dynamic>>> fetchNotifications({
    required String employeeId,
    String? token,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/notifications'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );

      if (res.statusCode >= 200 && res.statusCode < 300) {
        final data = jsonDecode(res.body);
        final list = (data['notifications'] as List<dynamic>?) ?? [];
        return list.cast<Map<String, dynamic>>();
      }
    } catch (_) {}
    return [];
  }

  /// Mark all notifications read
  static Future<bool> markNotificationsRead({required String employeeId, String? token}) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.patch(
          Uri.parse('$host/api/notifications'),
          headers: _headers(token: token, employeeId: employeeId),
          body: jsonEncode({'markAllRead': true}),
        ),
      );

      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (_) {
      return false;
    }
  }

  /// Update Dual Banking Accounts (Advances & Salary) in PostgreSQL
  static Future<bool> updateBankAccounts({
    required String employeeId,
    required String bankName,
    required String accountNumber,
    required String accountName,
    required String salaryBankName,
    required String salaryAccountNumber,
    required String salaryAccountName,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/$employeeId/banking'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'bankName': bankName,
          'accountNumber': accountNumber,
          'accountName': accountName,
          'salaryBankName': salaryBankName,
          'salaryAccountNumber': salaryAccountNumber,
          'salaryAccountName': salaryAccountName,
        }),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not update banking accounts.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Failed to update bank details.');
    }
  }

  /// Update Corporate Contact Phone Number in PostgreSQL
  static Future<bool> updatePhoneNumber({
    required String employeeId,
    required String phone,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/$employeeId/contact'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'phone': phone}),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not update phone number.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Failed to update phone number.');
    }
  }

  /// Change Staff Account Password
  static Future<bool> changePassword({
    required String employeeId,
    required String oldPassword,
    required String newPassword,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/$employeeId/password'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'oldPassword': oldPassword,
          'newPassword': newPassword,
        }),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not change password.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Failed to change password.');
    }
  }

  /// Register new staff member with mandatory passport photograph and verified banking
  static Future<Map<String, dynamic>> registerStaff({
    required String avatarUrl,
    required String fullName,
    required String email,
    required String password,
    required String phone,
    required String gender,
    required String maritalStatus,
    required String dateOfBirth,
    required String highestEducation,
    required String residentialAddress,
    required String cityState,
    required String subsidiary,
    required String department,
    required String jobTitle,
    required String staffGrade,
    required String workLocation,
    required String resumptionDate,
    required String bankName,
    required String accountNumber,
    required String accountName,
    required bool useSameAccountForSalary,
    String? salaryBankName,
    String? salaryAccountNumber,
    String? salaryAccountName,
    required String nin,
    String? bvn,
    required String stateOfOrigin,
    required String lga,
    required String nextOfKinName,
    required String nextOfKinRelationship,
    required String nextOfKinPhone,
    required String nextOfKinAddress,
  }) async {
    final response = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/auth/signup'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'avatarUrl': avatarUrl,
          'fullName': fullName,
          'email': email.trim().toLowerCase(),
          'password': password,
          'phone': phone,
          'gender': gender,
          'maritalStatus': maritalStatus,
          'dateOfBirth': dateOfBirth,
          'highestEducation': highestEducation,
          'residentialAddress': residentialAddress,
          'cityState': cityState,
          'subsidiaryId': subsidiary,
          'departmentId': department,
          'jobTitle': jobTitle,
          'staffGrade': staffGrade,
          'workLocation': workLocation,
          'resumptionDate': resumptionDate,
          'bankName': bankName,
          'accountNumber': accountNumber,
          'accountName': accountName,
          'useSameAccountForSalary': useSameAccountForSalary,
          'salaryBankName': salaryBankName ?? bankName,
          'salaryAccountNumber': salaryAccountNumber ?? accountNumber,
          'salaryAccountName': salaryAccountName ?? accountName,
          'nin': nin,
          'bvn': bvn ?? '',
          'stateOfOrigin': stateOfOrigin,
          'lga': lga,
          'nextOfKinName': nextOfKinName,
          'nextOfKinRelationship': nextOfKinRelationship,
          'nextOfKinPhone': nextOfKinPhone,
          'nextOfKinAddress': nextOfKinAddress,
        }),
      ),
      timeout: const Duration(seconds: 25),
    );

    Map<String, dynamic> data = {};
    if (response.body.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) {
          data = decoded;
        }
      } catch (_) {
        throw Exception('Server returned an unexpected response (${response.statusCode}). Please try again.');
      }
    } else if (response.statusCode != 200) {
      throw Exception('Server is temporarily unavailable (${response.statusCode}). Please retry in a moment.');
    }

    if (response.statusCode == 200 || response.statusCode == 201) {
      return {
        'success': true,
        'employeeNumber': data['employeeNumber'] ??
            'BEMS-REG-${DateTime.now().millisecondsSinceEpoch % 10000}',
        'message': data['message'] ??
            'Registration successful! Your staff account has been submitted for Admin sign-off.',
      };
    }

    final errorMessage = data['error']?.toString() ??
        'Registration failed. Please check your information.';
    return {'success': false, 'error': errorMessage};
  }

  /// Request Password Reset Link via corporate email
  static Future<Map<String, dynamic>> requestPasswordReset(String email) async {
    final response = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/auth/magic-link'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'email': email.trim().toLowerCase(), 'portal': 'staff'}),
      ),
    );

    Map<String, dynamic> data = {};
    if (response.body.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) {
          data = decoded;
        }
      } catch (_) {
        throw Exception('Server returned an unexpected response (${response.statusCode}). Please try again.');
      }
    } else if (response.statusCode != 200) {
      throw Exception('Server is temporarily unavailable (${response.statusCode}). Please retry in a moment.');
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return {
        'success': true,
        'message': data['message'] ?? 'Password reset link sent to $email'
      };
    }

    return {
      'success': false,
      'error': data['error'] ?? 'Could not dispatch password reset link.'
    };
  }

  /// Reset Password with Token / OTP verification
  static Future<bool> resetPasswordWithToken({
    required String email,
    required String code,
    required String newPassword,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/auth/reset-password'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email.trim().toLowerCase(),
          'portal': 'staff',
          'code': code.trim(),
          'newPassword': newPassword,
        }),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) return true;

    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not reset password.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Password reset failed.');
    }
  }

  /// ----------------------------------------------------
  /// REQUEST-SPECIFIC CHAT & COLLABORATION
  /// ----------------------------------------------------

  /// Fetch conversation thread, participants, and timeline messages for a specific request
  static Future<Map<String, dynamic>> getRequestChat({
    required String requestNumber,
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/requests/${Uri.encodeComponent(requestNumber)}/action'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(data as Map);
    }
    throw Exception(data['error']?.toString() ?? 'Could not load request messages.');
  }

  /// Post a message to the request collaboration channel (public group or private mention)
  static Future<Map<String, dynamic>> sendRequestMessage({
    required String requestNumber,
    required String employeeId,
    required String text,
    String visibility = 'GROUP',
    String? recipientId,
    String? attachmentUrl,
    String? attachmentName,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/requests/${Uri.encodeComponent(requestNumber)}/action'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'action': 'SEND_MESSAGE',
          'text': text.trim(),
          'visibility': visibility,
          if (recipientId != null) 'recipientId': recipientId,
          if (attachmentUrl != null) 'attachmentUrl': attachmentUrl,
          if (attachmentName != null) 'attachmentName': attachmentName,
        }),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(data as Map);
    }
    throw Exception(data['error']?.toString() ?? 'Could not post message.');
  }

  /// ----------------------------------------------------
  /// GENERAL STAFF ↔ ADMIN HELPDESK CHAT
  /// ----------------------------------------------------

  /// Fetch direct messages between this staff member and company administrators
  static Future<List<Map<String, dynamic>>> getAdminChat({
    required String employeeId,
    String channel = 'GMD',
    String? token,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/staff/chat/admin?channel=$channel'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );

      final data = jsonDecode(res.body);
      if (res.statusCode >= 200 && res.statusCode < 300 && data['messages'] != null) {
        return List<Map<String, dynamic>>.from(data['messages']);
      }
    } catch (_) {}
    return [];
  }

  /// Send a general message from staff to administrators
  static Future<Map<String, dynamic>> sendAdminMessage({
    required String employeeId,
    required String text,
    String channel = 'GMD',
    String? attachmentUrl,
    String? attachmentName,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/chat/admin'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'message': text.trim(),
          'channel': channel,
          if (attachmentUrl != null) 'attachmentUrl': attachmentUrl,
          if (attachmentName != null) 'attachmentName': attachmentName,
        }),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(data['message'] as Map);
    }
    throw Exception(data['error']?.toString() ?? 'Could not send message to admin.');
  }

  /// Fetch unread Support Helpdesk and Request-Loop message counts for Staff
  static Future<Map<String, dynamic>> fetchUnreadChatSummary({
    required String employeeId,
    String? token,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/staff/chat/unread'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final data = jsonDecode(res.body);
        if (data is Map) {
          return Map<String, dynamic>.from(data);
        }
      }
    } catch (_) {}
    return {
      'unreadCount': 0,
      'latestMessage': null,
      'requestUnreadCount': 0,
      'unreadRequestNumbers': <String>[],
      'latestRequestMessage': null,
    };
  }

  /// Update staff avatar in database
  static Future<bool> updateEmployeeAvatar({
    required String employeeId,
    required String avatarUrl,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/$employeeId/contact'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'avatarUrl': avatarUrl}),
      ),
    );

    if (res.statusCode >= 200 && res.statusCode < 300) {
      return true;
    }
    try {
      final data = jsonDecode(res.body);
      throw Exception(data['error']?.toString() ?? 'Could not save passport photograph to profile.');
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Could not save passport photograph to profile.');
    }
  }

  /// Delete/retract a fund request before admin approval
  static Future<bool> deleteFundRequest({
    required String requestNumber,
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.delete(
        Uri.parse('$host/api/requests/${Uri.encodeComponent(requestNumber)}'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return true;
    }
    throw Exception(data['error']?.toString() ?? 'Failed to delete fund request.');
  }

  /// Edit/update a fund request before admin approval
  static Future<Map<String, dynamic>> updateFundRequest({
    required String requestNumber,
    required String employeeId,
    required String title,
    required double amountNaira,
    required String category,
    required String urgency,
    required String justification,
    required String deliverable,
    bool isRecurring = false,
    String? recurringInterval,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/requests/${Uri.encodeComponent(requestNumber)}'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'title': title,
          'amountNaira': amountNaira,
          'category': category,
          'urgency': urgency,
          'justification': justification,
          'expectedDeliverable': deliverable,
          'isRecurring': isRecurring,
          if (recurringInterval != null) 'recurringInterval': recurringInterval,
        }),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(data as Map);
    }
    throw Exception(data['error']?.toString() ?? 'Failed to update fund request.');
  }

  /// Verify device geofence perimeter before unlocking QR scanner
  static Future<Map<String, dynamic>> verifyGeofence({
    required String employeeId,
    required double latitude,
    required double longitude,
    String? stationCode,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/attendance/verify-geofence'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'employeeId': employeeId,
          'latitude': latitude,
          'longitude': longitude,
          if (stationCode != null) 'stationCode': stationCode,
        }),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data as Map<String, dynamic>;
    }
    throw Exception(data['error']?.toString() ?? 'Geofence check failed.');
  }

  /// Punch attendance (CHECK_IN or CHECK_OUT) using dual geofence + scanned dynamic QR token
  static Future<Map<String, dynamic>> punchAttendance({
    required String employeeId,
    required String qrToken,
    required double latitude,
    required double longitude,
    required String type, // 'CHECK_IN' | 'CHECK_OUT'
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/attendance/punch'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'employeeId': employeeId,
          'qrToken': qrToken,
          'latitude': latitude,
          'longitude': longitude,
          'type': type,
        }),
      ),
    );

    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data as Map<String, dynamic>;
    }
    throw Exception(data['error']?.toString() ?? 'Attendance punch failed.');
  }

  /// Fetch today's attendance bundle: punch record, isOffDay, and isExempt
  static Future<Map<String, dynamic>> fetchTodayAttendanceBundle({
    required String employeeId,
    String? token,
  }) async {
    try {
      final now = DateTime.now();
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/attendance/timesheet?employeeId=${Uri.encodeComponent(employeeId)}&month=${now.month}&year=${now.year}'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
      );
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final data = jsonDecode(res.body);
        final records = data['records'] as List<dynamic>? ?? [];
        final todayPrefix = "${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}";
        final match = records.firstWhere(
          (r) => r['workDate'] == todayPrefix,
          orElse: () => null,
        ) as Map<String, dynamic>?;

        final days = data['days'] as List<dynamic>? ?? [];
        final todayDay = days.firstWhere(
          (d) => d['workDate'] == todayPrefix || d['date'] == todayPrefix,
          orElse: () => null,
        );

        final bool isOffDay = todayDay != null
            ? (todayDay['isOffDay'] == true)
            : (now.weekday == DateTime.saturday || now.weekday == DateTime.sunday);

        final bool isExempt = data['employee']?['workSchedule']?['isExempt'] == true;

        return {
          'record': match,
          'isOffDay': isOffDay,
          'isExempt': isExempt,
        };
      }
    } catch (_) {}

    final now = DateTime.now();
    return {
      'record': null,
      'isOffDay': now.weekday == DateTime.saturday || now.weekday == DateTime.sunday,
      'isExempt': false,
    };
  }

  /// Fetch today's personal attendance punch record
  static Future<Map<String, dynamic>?> fetchTodayAttendance({
    required String employeeId,
    String? token,
  }) async {
    final bundle = await fetchTodayAttendanceBundle(employeeId: employeeId, token: token);
    return bundle['record'] as Map<String, dynamic>?;
  }

  /// Fetch full monthly timesheet with calendar days and summary metrics
  static Future<Map<String, dynamic>> fetchMonthlyTimesheet({
    required String employeeId,
    required int month,
    required int year,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/attendance/timesheet?employeeId=${Uri.encodeComponent(employeeId)}&month=$month&year=$year'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data as Map<String, dynamic>;
    }
    throw Exception(data['error']?.toString() ?? 'Failed to load timesheet.');
  }

  /// Fetch staff member's salary compensation agreement and monthly payslip vouchers
  static Future<Map<String, dynamic>> fetchMyPayslips({
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/payroll/my-payments'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data as Map<String, dynamic>;
    }
    throw Exception(data['error']?.toString() ?? 'Failed to load payslips.');
  }

  /// Confirm salary voucher disbursement (I Received It vs Report Issue)
  static Future<bool> confirmPayslipDisbursement({
    required String disbursementId,
    required String decision,
    String? note,
    String? employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/disbursements/confirm'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'disbursementId': disbursementId,
          'decision': decision,
          'note': note,
        }),
      ),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return true;
    }
    throw Exception(data['error']?.toString() ?? 'Failed to confirm salary payment.');
  }

  /// Real-time Monnify Bank Account Verification API
  static Future<Map<String, dynamic>> verifyBankAccount({
    required String accountNumber,
    required String bankName,
    String? bankCode,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/banking/verify-account'),
        headers: _headers(),
        body: jsonEncode({
          'accountNumber': accountNumber,
          'bankName': bankName,
          if (bankCode != null && bankCode.isNotEmpty) 'bankCode': bankCode,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300 && data['isValid'] == true) {
      return data as Map<String, dynamic>;
    }
    throw Exception(data['message']?.toString() ?? 'Account verification failed.');
  }

  /// Fetch supported Nigerian commercial banks & fintechs
  static Future<List<Map<String, dynamic>>> fetchSupportedBanks() async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/banking/banks'),
          headers: _headers(),
        ),
        timeout: const Duration(seconds: 8),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data['banks'] is List) {
          return List<Map<String, dynamic>>.from(data['banks']);
        }
      }
    } catch (_) {}
    return [];
  }

  /// Check if administrator has triggered a mandatory profile update request
  static Future<Map<String, dynamic>?> fetchPendingProfileUpdate({
    required String employeeId,
    String? token,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/staff/profile/pending-update'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
        timeout: const Duration(seconds: 10),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic> && data['hasPendingUpdate'] == true) {
          return data;
        }
      }
    } catch (_) {}
    return null;
  }

  /// Submit profile updates to clear the administrative gate
  static Future<Map<String, dynamic>> submitProfileUpdate({
    required String employeeId,
    required String requestId,
    required Map<String, dynamic> updates,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/profile/submit-update'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'requestId': requestId,
          'updates': updates,
        }),
      ),
      timeout: const Duration(seconds: 15),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Failed to submit profile updates.');
  }

  /// Operations Phase 1: Fetch assigned work orders, dispatches, sites, and services
  static Future<Map<String, dynamic>> fetchOperationsInbox({
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/operations/staff/inbox'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not load Operations inbox.');
  }

  /// Operations Phase 1: Raise a Service Request / Work Order from Staff App
  static Future<Map<String, dynamic>> createOperationsServiceRequest({
    required String employeeId,
    required String title,
    String? description,
    String? siteId,
    String? serviceId,
    String priority = 'MEDIUM',
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/operations/work-orders'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'title': title,
          'description': description,
          'siteId': siteId,
          'serviceId': serviceId,
          'priority': priority,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit service request.');
  }

  /// Operations Phase 1: Update Work Order status or post a work log note
  static Future<Map<String, dynamic>> updateOperationsWorkOrder({
    required String employeeId,
    required String workOrderId,
    String? status,
    String? reason,
    bool commentOnly = false,
    String? message,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/operations/work-orders/$workOrderId'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          if (status != null) 'status': status,
          if (reason != null && reason.isNotEmpty) 'reason': reason,
          if (commentOnly) 'commentOnly': true,
          if (message != null && message.isNotEmpty) 'message': message,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not update work order.');
  }

  /// Operations Phase 2/3: Sync offline work-order drafts
  static Future<Map<String, dynamic>> syncOperationsDrafts({
    required String employeeId,
    required List<Map<String, dynamic>> drafts,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/operations/staff/sync'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'drafts': drafts}),
      ),
      timeout: const Duration(seconds: 15),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Offline sync failed.');
  }

  /// Operations Phase 2: Report field incident from Staff App
  static Future<Map<String, dynamic>> reportOperationsIncident({
    required String employeeId,
    required String title,
    required String description,
    String severity = 'MEDIUM',
    String? siteId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/operations/incidents'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'title': title,
          'description': description,
          'severity': severity,
          'siteId': siteId,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not report incident.');
  }

  /// Operations Phase 2: Acknowledge shift handover
  static Future<Map<String, dynamic>> acknowledgeOperationsHandover({
    required String employeeId,
    required String handoverId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/operations/handovers'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'id': handoverId}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not acknowledge handover.');
  }

  /// Fetch Staff Self-Service HR Workspace (/api/staff/hr)
  static Future<Map<String, dynamic>> fetchMyHrWorkspace(StaffUser user) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/staff/hr'),
        headers: _headers(token: user.token, employeeId: user.id),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not load HR workspace.');
  }

  /// Submit a Staff Leave Request (/api/staff/hr)
  static Future<Map<String, dynamic>> submitLeaveRequest({
    required StaffUser user,
    required String leaveType,
    required String startDate,
    required String endDate,
    required String reason,
    String? handoverNotes,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/hr'),
        headers: _headers(token: user.token, employeeId: user.id),
        body: jsonEncode({
          'action': 'REQUEST_LEAVE',
          'leaveType': leaveType,
          'startDate': startDate,
          'endDate': endDate,
          'reason': reason,
          'handoverNotes': handoverNotes,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit leave request.');
  }

  /// Submit a Staff HR Request Ticket (/api/staff/hr)
  static Future<Map<String, dynamic>> submitHrRequestTicket({
    required StaffUser user,
    required String category,
    required String subject,
    required String description,
    String priority = 'NORMAL',
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/hr'),
        headers: _headers(token: user.token, employeeId: user.id),
        body: jsonEncode({
          'action': 'SUBMIT_HR_REQUEST',
          'category': category,
          'subject': subject,
          'description': description,
          'priority': priority,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit HR request.');
  }

  /// Generic Staff Self-Service HR Action (/api/staff/hr)
  static Future<Map<String, dynamic>> postHrAction({
    required StaffUser user,
    required Map<String, dynamic> payload,
    String fallbackError = 'Could not process HR action.',
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/staff/hr'),
        headers: _headers(token: user.token, employeeId: user.id),
        body: jsonEncode(payload),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? fallbackError);
  }

  /// Cancel a pending Staff Leave Request (/api/staff/hr)
  static Future<void> cancelLeaveRequest({
    required StaffUser user,
    required String leaveId,
  }) async {
    await postHrAction(
      user: user,
      payload: {'action': 'CANCEL_LEAVE', 'leaveId': leaveId},
      fallbackError: 'Could not cancel leave request.',
    );
  }

  /// Request attendance excuse / deduction waiver (/api/staff/hr)
  static Future<void> requestAttendanceExcuse({
    required StaffUser user,
    required String attendanceId,
    required String excuseReason,
  }) async {
    await postHrAction(
      user: user,
      payload: {
        'action': 'REQUEST_ATTENDANCE_EXCUSE',
        'attendanceId': attendanceId,
        'excuseReason': excuseReason,
      },
      fallbackError: 'Could not submit attendance excuse.',
    );
  }

  /// Dispute a proposed payroll deduction adjustment (/api/staff/hr)
  static Future<void> disputeDeduction({
    required StaffUser user,
    required String adjustmentId,
    required String disputeNote,
  }) async {
    await postHrAction(
      user: user,
      payload: {
        'action': 'DISPUTE_DEDUCTION',
        'adjustmentId': adjustmentId,
        'disputeNote': disputeNote,
      },
      fallbackError: 'Could not dispute deduction.',
    );
  }

  /// Acknowledge / digitally sign an HR document (/api/staff/hr)
  static Future<void> signHrDocument({
    required StaffUser user,
    required String documentId,
  }) async {
    await postHrAction(
      user: user,
      payload: {'action': 'SIGN_DOCUMENT', 'documentId': documentId},
      fallbackError: 'Could not sign document.',
    );
  }

  // ===========================================================================
  // PRODUCT MANAGEMENT & INNOVATION SYSTEM (STAFF APP WORKSPACE)
  // ===========================================================================

  /// Fetch Staff Product Management & Innovation Workspace (/api/innovation/staff/inbox)
  static Future<Map<String, dynamic>> fetchInnovationInbox({
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/innovation/staff/inbox'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not load Product Management workspace.');
  }

  /// Submit an Idea with idempotent clientSubmissionId (/api/innovation/ideas)
  static Future<Map<String, dynamic>> submitProductIdea({
    required String employeeId,
    required Map<String, dynamic> payload,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/innovation/ideas'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode(payload),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit product idea.');
  }

  /// Vote or withdraw an Idea (/api/innovation/ideas)
  static Future<Map<String, dynamic>> patchProductIdea({
    required String employeeId,
    required String ideaId,
    required String action,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/innovation/ideas'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'id': ideaId, 'action': action}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not update idea.');
  }

  /// Add Sticky Note or Convert Canvas Object (/api/innovation/canvases)
  static Future<Map<String, dynamic>> postCanvasAction({
    required String employeeId,
    required Map<String, dynamic> payload,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/innovation/canvases'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode(payload),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not update brainstorming canvas.');
  }

  /// Vote on Canvas Sticky Note (/api/innovation/canvases)
  static Future<Map<String, dynamic>> voteCanvasObject({
    required String employeeId,
    required String objectId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/innovation/canvases'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'action': 'VOTE_OBJECT', 'objectId': objectId}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not vote on canvas note.');
  }

  /// Submit Staff Product Feedback or Research Observation (/api/innovation/discovery)
  static Future<Map<String, dynamic>> postDiscoveryAction({
    required String employeeId,
    required Map<String, dynamic> payload,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/innovation/discovery'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode(payload),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit feedback.');
  }

  /// Synchronize Offline Innovation Drafts (/api/innovation/staff/sync)
  static Future<Map<String, dynamic>> syncInnovationDrafts({
    required String employeeId,
    required List<Map<String, dynamic>> drafts,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/innovation/staff/sync'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'drafts': drafts}),
      ),
      timeout: const Duration(seconds: 15),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not sync offline product drafts.');
  }

  // =========================================================================
  // PROJECT MANAGEMENT SYSTEM (STAFF PORTAL & MOBILE)
  // =========================================================================

  static Future<Map<String, dynamic>> fetchStaffProjects({
    required String employeeId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/projects?view=staff'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
      timeout: const Duration(seconds: 15),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not load your assigned projects.');
  }

  static Future<Map<String, dynamic>> createProjectWorkItem({
    required String employeeId,
    required String projectId,
    required String title,
    String description = '',
    String priority = 'MEDIUM',
    String? dueDate,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/projects/work-items?view=staff'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'projectId': projectId,
          'title': title,
          'description': description,
          'priority': priority,
          'assigneeId': employeeId,
          if (dueDate != null && dueDate.isNotEmpty) 'dueDate': dueDate,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not create task.');
  }

  static Future<Map<String, dynamic>> updateProjectWorkItem({
    required String employeeId,
    required String id,
    required Map<String, dynamic> patch,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/projects/work-items?view=staff'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'id': id, ...patch}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not update task.');
  }

  static Future<Map<String, dynamic>> markMyDeliverableCompleted({
    required String employeeId,
    required String memberId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.patch(
        Uri.parse('$host/api/projects/staff-timelines?view=staff'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'memberId': memberId, 'action': 'MARK_COMPLETED'}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not mark deliverable complete.');
  }

  static Future<Map<String, dynamic>> fetchProjectChatWorkspace({
    required String employeeId,
    required String projectId,
    String? channelId,
    String? token,
  }) async {
    final q = channelId != null && channelId.isNotEmpty
        ? '&channelId=${Uri.encodeComponent(channelId)}'
        : '';
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/projects/chat?projectId=${Uri.encodeComponent(projectId)}$q'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not load project chat.');
  }

  static Future<Map<String, dynamic>> sendProjectChatAction({
    required String employeeId,
    required Map<String, dynamic> payload,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/projects/chat'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode(payload),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not complete chat action.');
  }

  static Future<Map<String, dynamic>> logProjectTimeEntry({
    required String employeeId,
    required String projectId,
    String? workItemId,
    required String workDate,
    required double hours,
    required String description,
    bool isBillable = true,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/projects?view=staff'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'action': 'LOG_TIME_ENTRY',
          'projectId': projectId,
          if (workItemId != null && workItemId.isNotEmpty) 'workItemId': workItemId,
          'workDate': workDate,
          'hours': hours,
          'description': description,
          'isBillable': isBillable,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not log hours.');
  }

  static Future<List<dynamic>> fetchProjectChat({
    required String employeeId,
    required String projectId,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.get(
        Uri.parse('$host/api/projects/chat?projectId=${Uri.encodeComponent(projectId)}'),
        headers: _headers(token: token, employeeId: employeeId),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      if (data is Map<String, dynamic> && data['messages'] is List) {
        return data['messages'] as List<dynamic>;
      }
      return [];
    }
    throw Exception(data['error']?.toString() ?? 'Could not load project chat.');
  }

  static Future<Map<String, dynamic>> sendProjectChatMessage({
    required String employeeId,
    required String projectId,
    required String content,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/projects/chat'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({'projectId': projectId, 'content': content}),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not send message.');
  }

  static Future<Map<String, dynamic>> submitProjectHandover({
    required String employeeId,
    required String projectId,
    required String summary,
    required String deliverables,
    List<String> technologies = const [],
    String? repoUrl,
    String? documentationUrl,
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.post(
        Uri.parse('$host/api/projects/handover'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'action': 'SUBMIT_HANDOVER',
          'projectId': projectId,
          'summary': summary,
          'deliverablesSummary': deliverables,
          'technologies': technologies,
          if (repoUrl != null && repoUrl.isNotEmpty) 'repositoryUrl': repoUrl,
          if (documentationUrl != null && documentationUrl.isNotEmpty) 'documentationUrl': documentationUrl,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not submit handover package.');
  }

  static Future<Map<String, dynamic>> submitProjectCredential({
    required String employeeId,
    required String projectId,
    required String toolName,
    String category = 'TECH_STACK',
    String environment = 'PROD',
    String? loginUrl,
    required String username,
    required String secret,
    double costNgn = 0,
    String billingCycle = 'MONTHLY',
    String notes = '',
    String? token,
  }) async {
    final res = await _executeWithFailover(
      (host) => http.put(
        Uri.parse('$host/api/projects/handover'),
        headers: _headers(token: token, employeeId: employeeId),
        body: jsonEncode({
          'projectId': projectId,
          'toolName': toolName,
          'category': category,
          'environment': environment,
          if (loginUrl != null && loginUrl.isNotEmpty) 'loginUrl': loginUrl,
          'username': username,
          'secret': secret,
          'costNgn': costNgn,
          'billingCycle': billingCycle,
          'connectToFinance': costNgn > 0,
          'notes': notes,
        }),
      ),
      timeout: const Duration(seconds: 12),
    );
    final data = res.body.trim().isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data is Map<String, dynamic> ? data : {};
    }
    throw Exception(data['error']?.toString() ?? 'Could not save encrypted credential.');
  }

  /// Check whether the signed-in staff member needs to enroll their Reception Kiosk Face ID.
  static Future<Map<String, dynamic>?> fetchFaceProfileStatus({
    String? token,
    String? employeeId,
  }) async {
    try {
      final res = await _executeWithFailover(
        (host) => http.get(
          Uri.parse('$host/api/attendance/face/profile'),
          headers: _headers(token: token, employeeId: employeeId),
        ),
        timeout: const Duration(seconds: 10),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return null;
  }
}
