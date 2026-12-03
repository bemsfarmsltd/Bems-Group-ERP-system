import 'dart:convert';
import 'package:flutter/material.dart';
import '../../models/staff_models.dart';
import '../../services/staff_api_service.dart';
import '../../theme/subsidiary_theme.dart';

class StaffProjectsScreen extends StatefulWidget {
  final StaffUser user;

  const StaffProjectsScreen({super.key, required this.user});

  @override
  State<StaffProjectsScreen> createState() => _StaffProjectsScreenState();
}

class _StaffProjectsScreenState extends State<StaffProjectsScreen> {
  int _tabIndex = 0; // 0: Projects & Hub, 1: Board & Tasks, 2: Timesheets, 3: BEMS Slack, 4: Handover & Vault
  bool _loading = true;
  String? _error;

  List<dynamic> _projects = [];
  List<dynamic> _workItems = [];
  List<dynamic> _milestones = [];
  List<dynamic> _sprints = [];
  List<dynamic> _timeEntries = [];

  // Project Hub Drill-Down
  Map<String, dynamic>? _activeHubProject;
  int _hubSubTab = 0; // 0: Board, 1: Milestones & Sprints, 2: Timesheets, 3: BEMS Slack
  bool _includeSubProjects = true;

  // Board & Task Filters
  bool _boardView = true;
  String _taskStatusFilter = 'ALL';
  String _taskSearch = '';

  // BEMS Slack State
  String? _selectedChatProjectId;
  List<dynamic> _chatChannels = [];
  String? _activeChannelId;
  List<dynamic> _chatMessages = [];
  List<dynamic> _involvedParticipants = [];
  String _chatTargetMode = 'ALL_INVOLVED'; // ALL_INVOLVED | SPECIFIC_PEOPLE
  final Set<String> _selectedRecipientIds = {};
  bool _loadingChat = false;
  bool _sendingChat = false;
  final TextEditingController _chatCtrl = TextEditingController();

  // Timesheet Logger State
  final TextEditingController _timeHoursCtrl = TextEditingController(text: '4');
  final TextEditingController _timeDescCtrl = TextEditingController();
  String? _timeProjectId;
  String? _timeWorkItemId;
  bool _savingTime = false;

  // Handover & Encrypted Vault State
  String? _handoverProjectId;
  final TextEditingController _docTitleCtrl = TextEditingController();
  final TextEditingController _docUrlCtrl = TextEditingController();
  final TextEditingController _docSummaryCtrl = TextEditingController();
  final TextEditingController _techCtrl = TextEditingController(text: 'Next.js, Fastify, PostgreSQL, Flutter');
  final TextEditingController _toolNameCtrl = TextEditingController();
  final TextEditingController _toolUrlCtrl = TextEditingController();
  final TextEditingController _toolUserCtrl = TextEditingController();
  final TextEditingController _toolSecretCtrl = TextEditingController();
  final TextEditingController _toolCostCtrl = TextEditingController();
  final TextEditingController _toolNotesCtrl = TextEditingController();
  String _toolCategory = 'TECH_STACK';
  String _toolEnv = 'PROD';
  bool _submittingHandover = false;

  static const List<Map<String, String>> _boardColumns = [
    {'key': 'BACKLOG', 'label': 'Backlog'},
    {'key': 'TODO', 'label': 'To Do'},
    {'key': 'IN_PROGRESS', 'label': 'In Progress'},
    {'key': 'IN_REVIEW', 'label': 'In Review'},
    {'key': 'QA_TESTING', 'label': 'QA Testing'},
    {'key': 'DONE', 'label': 'Done'},
  ];

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _chatCtrl.dispose();
    _timeHoursCtrl.dispose();
    _timeDescCtrl.dispose();
    _docTitleCtrl.dispose();
    _docUrlCtrl.dispose();
    _docSummaryCtrl.dispose();
    _techCtrl.dispose();
    _toolNameCtrl.dispose();
    _toolUrlCtrl.dispose();
    _toolUserCtrl.dispose();
    _toolSecretCtrl.dispose();
    _toolCostCtrl.dispose();
    _toolNotesCtrl.dispose();
    super.dispose();
  }

  Color get _brandColor => SubsidiaryTheme.current.color;

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final json = await StaffApiService.fetchStaffProjects(
        employeeId: widget.user.id,
        token: widget.user.token,
      );
      if (!mounted) return;
      final projects = (json['projects'] as List?) ?? [];
      final workItems = (json['workItems'] as List?) ?? [];
      final milestones = (json['milestones'] as List?) ?? [];
      final sprints = (json['sprints'] as List?) ?? [];
      final timeEntries = (json['timeEntries'] as List?) ?? [];

      setState(() {
        _projects = projects;
        _workItems = workItems;
        _milestones = milestones;
        _sprints = sprints;
        _timeEntries = timeEntries;
        if (_activeHubProject != null) {
          final updated = projects.cast<Map<String, dynamic>?>().firstWhere(
                (p) => p?['id'] == _activeHubProject?['id'],
                orElse: () => null,
              );
          if (updated != null) _activeHubProject = updated;
        }
        if (projects.isNotEmpty) {
          _selectedChatProjectId ??= projects.first['id']?.toString();
          _timeProjectId ??= projects.first['id']?.toString();
          _handoverProjectId ??= projects.first['id']?.toString();
        }
        _loading = false;
      });
      if (_selectedChatProjectId != null) {
        await _loadChatWorkspace(_selectedChatProjectId!, channelId: _activeChannelId);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _loadChatWorkspace(String projectId, {String? channelId}) async {
    setState(() => _loadingChat = true);
    try {
      final data = await StaffApiService.fetchProjectChatWorkspace(
        employeeId: widget.user.id,
        projectId: projectId,
        channelId: channelId,
        token: widget.user.token,
      );
      if (!mounted) return;
      setState(() {
        _chatChannels = (data['channels'] as List?) ?? [];
        _activeChannelId = data['activeChannelId']?.toString() ?? (_chatChannels.isNotEmpty ? _chatChannels.first['id']?.toString() : null);
        _chatMessages = (data['messages'] as List?) ?? [];
        _involvedParticipants = (data['involvedParticipants'] as List?) ?? [];
        _loadingChat = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingChat = false);
    }
  }

  Future<void> _sendSlackMessage() async {
    final pid = _selectedChatProjectId;
    final cid = _activeChannelId;
    final text = _chatCtrl.text.trim();
    if (pid == null || cid == null || text.isEmpty || _sendingChat) return;

    final targetPeople = _chatTargetMode == 'SPECIFIC_PEOPLE'
        ? _involvedParticipants
            .where((p) => _selectedRecipientIds.contains(p['id']?.toString()))
            .map((p) => {'id': p['id'], 'legalName': p['legalName']})
            .toList()
        : <Map<String, dynamic>>[];

    setState(() => _sendingChat = true);
    try {
      await StaffApiService.sendProjectChatAction(
        employeeId: widget.user.id,
        token: widget.user.token,
        payload: {
          'action': 'SEND_MESSAGE',
          'projectId': pid,
          'channelId': cid,
          'body': text,
          'targetMode': _chatTargetMode,
          'targetPeople': targetPeople,
          'alsoSendDm': _chatTargetMode == 'SPECIFIC_PEOPLE',
          'scopeBroadcastLabel': _chatTargetMode == 'ALL_INVOLVED'
              ? 'All Involved (${_involvedParticipants.length})'
              : null,
        },
      );
      _chatCtrl.clear();
      await _loadChatWorkspace(pid, channelId: cid);
      if (text.startsWith('/task') || text.startsWith('/bug')) {
        await _loadData();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _sendingChat = false);
    }
  }

  Future<void> _updateTaskPatch(String workItemId, Map<String, dynamic> patch) async {
    try {
      await StaffApiService.updateProjectWorkItem(
        employeeId: widget.user.id,
        id: workItemId,
        patch: patch,
        token: widget.user.token,
      );
      await _loadData();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  Future<void> _markDeliverableDone(String memberId) async {
    try {
      await StaffApiService.markMyDeliverableCompleted(
        employeeId: widget.user.id,
        memberId: memberId,
        token: widget.user.token,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Deliverable marked complete!')),
      );
      await _loadData();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  Map<String, dynamic> _parseCustomFields(dynamic item) {
    final raw = item['customFieldsJson'];
    if (raw == null || raw.toString().isEmpty) return {};
    try {
      final p = jsonDecode(raw.toString());
      return p is Map<String, dynamic> ? p : {};
    } catch (_) {
      return {};
    }
  }

  Color _priorityColor(String priority) {
    switch (priority.toUpperCase()) {
      case 'URGENT':
        return const Color(0xFFDC2626);
      case 'HIGH':
        return const Color(0xFFEA580C);
      case 'LOW':
        return const Color(0xFF64748B);
      default:
        return const Color(0xFF2563EB);
    }
  }

  void _openCreateTaskSheet({String? defaultProjectId}) {
    if (_projects.isEmpty) return;
    String selectedProjectId = defaultProjectId ?? _projects.first['id'].toString();
    String priority = 'MEDIUM';
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final dueCtrl = TextEditingController();
    bool saving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Create Project Task / Story', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                  ],
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: selectedProjectId,
                  decoration: const InputDecoration(labelText: 'Project', border: OutlineInputBorder(), isDense: true),
                  items: _projects.map<DropdownMenuItem<String>>((p) {
                    return DropdownMenuItem(
                      value: p['id'].toString(),
                      child: Text('${p['projectCode'] ?? ''} · ${p['title'] ?? p['name'] ?? 'Project'}', overflow: TextOverflow.ellipsis),
                    );
                  }).toList(),
                  onChanged: (v) => setModalState(() => selectedProjectId = v ?? selectedProjectId),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Task / User Story Title',
                    hintText: 'e.g. Implement biometric check-in sync',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Description & Acceptance Notes',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: priority,
                        decoration: const InputDecoration(labelText: 'Priority', border: OutlineInputBorder(), isDense: true),
                        items: const [
                          DropdownMenuItem(value: 'LOW', child: Text('Low')),
                          DropdownMenuItem(value: 'MEDIUM', child: Text('Medium')),
                          DropdownMenuItem(value: 'HIGH', child: Text('High')),
                          DropdownMenuItem(value: 'URGENT', child: Text('Urgent')),
                        ],
                        onChanged: (v) => setModalState(() => priority = v ?? 'MEDIUM'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: dueCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Due Date (YYYY-MM-DD)',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _brandColor,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                    onPressed: saving
                        ? null
                        : () async {
                            if (titleCtrl.text.trim().isEmpty) return;
                            setModalState(() => saving = true);
                            try {
                              await StaffApiService.createProjectWorkItem(
                                employeeId: widget.user.id,
                                projectId: selectedProjectId,
                                title: titleCtrl.text.trim(),
                                description: descCtrl.text.trim(),
                                priority: priority,
                                dueDate: dueCtrl.text.trim(),
                                token: widget.user.token,
                              );
                              if (!ctx.mounted) return;
                              Navigator.pop(ctx);
                              await _loadData();
                            } finally {
                              if (ctx.mounted) setModalState(() => saving = false);
                            }
                          },
                    child: Text(saving ? 'Creating...' : 'Create Task'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _openIssueDetailSheet(dynamic item) {
    final cf = _parseCustomFields(item);
    String status = (item['status'] ?? 'TODO').toString();
    String priority = (item['priority'] ?? 'MEDIUM').toString();
    final descCtrl = TextEditingController(text: (item['description'] ?? '').toString());
    final ptsCtrl = TextEditingController(text: (item['storyPoints'] ?? 3).toString());
    bool saving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF7ED),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: const Color(0xFFFED7AA)),
                      ),
                      child: Text(
                        '${item['itemKey'] ?? 'TASK'} · ${item['itemType'] ?? 'TASK'}',
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFFEA580C)),
                      ),
                    ),
                    const Spacer(),
                    IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  (item['title'] ?? '').toString(),
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                ),
                const SizedBox(height: 12),
                if (cf['storyWant'] != null && cf['storyWant'].toString().isNotEmpty)
                  Container(
                    width: double.infinity,
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFF7ED),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFFED7AA)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('USER STORY', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFFEA580C))),
                        const SizedBox(height: 4),
                        Text(
                          'As a ${cf['storyRole'] ?? 'user'}, I want ${cf['storyWant']}, so that ${cf['storySoThat'] ?? 'value is delivered'}.',
                          style: const TextStyle(fontSize: 12.5, color: Color(0xFF334155), fontWeight: FontWeight.w500),
                        ),
                      ],
                    ),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: status,
                        decoration: const InputDecoration(labelText: 'Status', border: OutlineInputBorder(), isDense: true),
                        items: [
                          ..._boardColumns.map((c) => DropdownMenuItem(value: c['key'], child: Text(c['label']!))),
                          const DropdownMenuItem(value: 'BLOCKED', child: Text('Blocked')),
                        ],
                        onChanged: (v) => setModalState(() => status = v ?? status),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: priority,
                        decoration: const InputDecoration(labelText: 'Priority', border: OutlineInputBorder(), isDense: true),
                        items: const [
                          DropdownMenuItem(value: 'URGENT', child: Text('Urgent')),
                          DropdownMenuItem(value: 'HIGH', child: Text('High')),
                          DropdownMenuItem(value: 'MEDIUM', child: Text('Medium')),
                          DropdownMenuItem(value: 'LOW', child: Text('Low')),
                        ],
                        onChanged: (v) => setModalState(() => priority = v ?? priority),
                      ),
                    ),
                    const SizedBox(width: 10),
                    SizedBox(
                      width: 75,
                      child: TextField(
                        controller: ptsCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Pts', border: OutlineInputBorder(), isDense: true),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLines: 4,
                  decoration: const InputDecoration(labelText: 'Description & Notes', border: OutlineInputBorder()),
                ),
                if (item['acceptanceCriteria'] != null && item['acceptanceCriteria'].toString().isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('ACCEPTANCE CRITERIA', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
                        const SizedBox(height: 4),
                        Text(item['acceptanceCriteria'].toString(), style: const TextStyle(fontSize: 12, color: Color(0xFF334155))),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.forum_outlined, size: 16),
                        label: Text('Open #${item['itemKey']} Loop'),
                        onPressed: () async {
                          final pid = item['projectId']?.toString();
                          Navigator.pop(ctx);
                          if (pid != null) {
                            setState(() {
                              _selectedChatProjectId = pid;
                              _tabIndex = 3;
                            });
                            await _loadChatWorkspace(pid);
                            final match = _chatChannels.cast<Map<String, dynamic>?>().firstWhere(
                                  (c) => c?['slug'] == 'issue-${item['itemKey'].toString().toLowerCase()}',
                                  orElse: () => null,
                                );
                            if (match != null) {
                              await _loadChatWorkspace(pid, channelId: match['id'].toString());
                            }
                          }
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(backgroundColor: _brandColor, foregroundColor: Colors.white),
                        onPressed: saving
                            ? null
                            : () async {
                                setModalState(() => saving = true);
                                await _updateTaskPatch(item['id'].toString(), {
                                  'status': status,
                                  'priority': priority,
                                  'description': descCtrl.text.trim(),
                                  'storyPoints': int.tryParse(ptsCtrl.text.trim()) ?? 3,
                                });
                                if (ctx.mounted) Navigator.pop(ctx);
                              },
                        child: Text(saving ? 'Saving...' : 'Save Changes'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final openTasksCount = _workItems.where((w) => !['DONE', 'ACCEPTED', 'ARCHIVED'].contains(w['status'])).length;
    final overdueCount = _projects.where((p) {
      final members = (p['members'] as List?) ?? [];
      final me = members.cast<Map<String, dynamic>?>().firstWhere((m) => m?['employeeId'] == widget.user.id, orElse: () => null);
      return me != null && ['OVERDUE', 'COMPLETED_LATE'].contains(me['slaStatus']);
    }).length;
    final pendingHandovers = _projects.where((p) {
      final handovers = (p['staffHandovers'] as List?) ?? [];
      final myH = handovers.cast<Map<String, dynamic>?>().firstWhere((h) => h?['employeeId'] == widget.user.id, orElse: () => null);
      return myH == null || myH['submissionStatus'] == 'PENDING';
    }).length;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
        title: Text(
          _activeHubProject != null
              ? '${_activeHubProject!['projectCode']} · ${_activeHubProject!['title'] ?? _activeHubProject!['name']}'
              : 'Project Management System',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        leading: _activeHubProject != null
            ? IconButton(
                icon: const Icon(Icons.arrow_back),
                onPressed: () => setState(() => _activeHubProject = null),
              )
            : null,
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadData),
        ],
      ),
      floatingActionButton: _projects.isNotEmpty
          ? FloatingActionButton.extended(
              backgroundColor: _brandColor,
              foregroundColor: Colors.white,
              onPressed: () => _openCreateTaskSheet(defaultProjectId: _activeHubProject?['id']?.toString()),
              icon: const Icon(Icons.add_task),
              label: const Text('New Issue', style: TextStyle(fontWeight: FontWeight.w700)),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!, style: const TextStyle(color: Color(0xFFDC2626))))
              : _activeHubProject != null
                  ? _buildProjectHubView(_activeHubProject!)
                  : Column(
                      children: [
                        // Top KPI Strip
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                          child: Row(
                            children: [
                              _kpiTile('PROJECTS', '${_projects.length}', _brandColor),
                              const SizedBox(width: 8),
                              _kpiTile('OPEN TASKS', '$openTasksCount', const Color(0xFF2563EB)),
                              const SizedBox(width: 8),
                              _kpiTile('SLA ALERTS', '$overdueCount', const Color(0xFFDC2626)),
                              const SizedBox(width: 8),
                              _kpiTile('HANDOVERS', '$pendingHandovers', const Color(0xFFD97706)),
                            ],
                          ),
                        ),

                        // Navigation Pills
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                          child: Row(
                            children: [
                              _navPill(0, 'Projects & Hubs', Icons.folder_copy_outlined),
                              const SizedBox(width: 8),
                              _navPill(1, 'Board & Tasks', Icons.view_kanban_outlined),
                              const SizedBox(width: 8),
                              _navPill(2, 'Timesheets', Icons.access_time),
                              const SizedBox(width: 8),
                              _navPill(3, 'BEMS Slack', Icons.forum_outlined),
                              const SizedBox(width: 8),
                              _navPill(4, 'Handover & Vault', Icons.verified_user_outlined),
                            ],
                          ),
                        ),

                        Expanded(
                          child: IndexedStack(
                            index: _tabIndex,
                            children: [
                              _buildProjectsTab(),
                              _buildBoardAndTasksTab(scopeProjectId: null),
                              _buildTimesheetsTab(scopeProjectId: null),
                              _buildSlackChatTab(),
                              _buildHandoverAndVaultTab(),
                            ],
                          ),
                        ),
                      ],
                    ),
    );
  }

  bool _isCompletedStatus(dynamic status) {
    final s = (status ?? '').toString().toUpperCase();
    return s == 'DONE' || s == 'ACCEPTED' || s == 'CLOSED' || s == 'COMPLETED' || s == 'DEPLOYED';
  }

  Map<String, dynamic>? _findProjectById(String? id) {
    if (id == null || id.isEmpty) return null;
    for (final raw in _projects) {
      final p = raw as Map<String, dynamic>;
      if (p['id']?.toString() == id) return p;
    }
    return null;
  }

  List<Map<String, dynamic>> _collectSubtreeProjects(String rootId) {
    final byId = <String, Map<String, dynamic>>{};
    final childrenByParent = <String, List<Map<String, dynamic>>>{};
    for (final raw in _projects) {
      final p = raw as Map<String, dynamic>;
      final id = p['id']?.toString();
      if (id == null || id.isEmpty) continue;
      byId[id] = p;
      final parentId = p['parentProjectId']?.toString();
      if (parentId != null && parentId.isNotEmpty) {
        childrenByParent.putIfAbsent(parentId, () => []).add(p);
      }
    }
    for (final list in childrenByParent.values) {
      list.sort((a, b) => (a['projectCode'] ?? a['title'] ?? '')
          .toString()
          .compareTo((b['projectCode'] ?? b['title'] ?? '').toString()));
    }
    final root = byId[rootId];
    if (root == null) return [];
    final visited = <String>{};
    final result = <Map<String, dynamic>>[];

    void visit(Map<String, dynamic> node, int depth) {
      final id = node['id']?.toString() ?? '';
      if (id.isEmpty || visited.contains(id) || depth > 100) return;
      visited.add(id);
      result.add({'project': node, 'depth': depth});
      for (final child in childrenByParent[id] ?? const <Map<String, dynamic>>[]) {
        visit(child, depth + 1);
      }
    }

    visit(root, 0);
    return result;
  }

  List<Map<String, dynamic>> _buildOrderedProjectForest() {
    final ids = _projects
        .map((raw) => (raw as Map<String, dynamic>)['id']?.toString() ?? '')
        .where((id) => id.isNotEmpty)
        .toSet();
    final roots = _projects.cast<Map<String, dynamic>>().where((p) {
      final parentId = p['parentProjectId']?.toString();
      return parentId == null || parentId.isEmpty || !ids.contains(parentId);
    }).toList()
      ..sort((a, b) => (a['projectCode'] ?? a['title'] ?? '')
          .toString()
          .compareTo((b['projectCode'] ?? b['title'] ?? '').toString()));

    final seen = <String>{};
    final ordered = <Map<String, dynamic>>[];
    for (final r in roots) {
      final rid = r['id']?.toString() ?? '';
      for (final entry in _collectSubtreeProjects(rid)) {
        final eid = (entry['project'] as Map<String, dynamic>)['id']?.toString() ?? '';
        if (eid.isNotEmpty && seen.add(eid)) {
          ordered.add(entry);
        }
      }
    }
    for (final raw in _projects.cast<Map<String, dynamic>>()) {
      final eid = raw['id']?.toString() ?? '';
      if (eid.isNotEmpty && seen.add(eid)) {
        ordered.add({'project': raw, 'depth': 0});
      }
    }
    return ordered;
  }

  Widget _buildProjectHubView(Map<String, dynamic> proj) {
    final pid = proj['id'].toString();
    final methodology = (proj['methodology'] ?? 'SCRUM').toString().toUpperCase();
    final subtreeEntries = _collectSubtreeProjects(pid);
    final hasSubProjects = subtreeEntries.length > 1;
    final subtreeIds = subtreeEntries
        .map((e) => (e['project'] as Map<String, dynamic>)['id']?.toString() ?? '')
        .where((id) => id.isNotEmpty)
        .toSet();
    final directCount = _workItems.where((w) => w['projectId']?.toString() == pid).length;
    final subtreeCount = _workItems.where((w) => subtreeIds.contains(w['projectId']?.toString())).length;
    final parentProj = _findProjectById(proj['parentProjectId']?.toString());

    return Column(
      children: [
        if (parentProj != null)
          Container(
            width: double.infinity,
            color: const Color(0xFFF8FAFC),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: InkWell(
              onTap: () {
                setState(() {
                  _activeHubProject = parentProj;
                  _hubSubTab = 0;
                  _includeSubProjects = true;
                  _selectedChatProjectId = parentProj['id'].toString();
                });
              },
              child: Row(
                children: [
                  const Icon(Icons.subdirectory_arrow_left, size: 14, color: Color(0xFFEA580C)),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Parent: ${parentProj['projectCode'] ?? ''} · ${parentProj['title'] ?? ''}',
                      style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
          ),
        Container(
          color: Colors.white,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFF7ED),
                    borderRadius: BorderRadius.circular(6),
                    border: Border.all(color: const Color(0xFFFED7AA)),
                  ),
                  child: Text(methodology, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFFEA580C))),
                ),
                const SizedBox(width: 10),
                _hubPill(0, 'Board & Issues', Icons.view_kanban_outlined),
                const SizedBox(width: 6),
                _hubPill(1, 'Milestones & Sprints', Icons.flag_outlined),
                const SizedBox(width: 6),
                _hubPill(2, 'Timesheets', Icons.access_time),
                const SizedBox(width: 6),
                _hubPill(3, 'BEMS Slack Loops', Icons.forum_outlined),
              ],
            ),
          ),
        ),
        if (hasSubProjects)
          Container(
            width: double.infinity,
            color: const Color(0xFFF8FAFC),
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 8),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  ChoiceChip(
                    label: Text(
                      'All in Tree ($subtreeCount tasks · ${subtreeEntries.length - 1} sub)',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: _includeSubProjects ? Colors.white : const Color(0xFF334155),
                      ),
                    ),
                    selected: _includeSubProjects,
                    selectedColor: _brandColor,
                    backgroundColor: Colors.white,
                    side: const BorderSide(color: Color(0xFFE2E8F0)),
                    onSelected: (_) => setState(() => _includeSubProjects = true),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    label: Text(
                      'Direct Only ($directCount)',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: !_includeSubProjects ? Colors.white : const Color(0xFF334155),
                      ),
                    ),
                    selected: !_includeSubProjects,
                    selectedColor: const Color(0xFF0F172A),
                    backgroundColor: Colors.white,
                    side: const BorderSide(color: Color(0xFFE2E8F0)),
                    onSelected: (_) => setState(() => _includeSubProjects = false),
                  ),
                ],
              ),
            ),
          ),
        const Divider(height: 1),
        Expanded(
          child: IndexedStack(
            index: _hubSubTab,
            children: [
              _buildBoardAndTasksTab(scopeProjectId: pid),
              _buildMilestonesAndSprintsTab(pid),
              _buildTimesheetsTab(scopeProjectId: pid),
              _buildSlackChatTab(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _hubPill(int idx, String label, IconData icon) {
    final active = _hubSubTab == idx;
    return InkWell(
      onTap: () async {
        setState(() => _hubSubTab = idx);
        if (idx == 3 && _activeHubProject != null) {
          _selectedChatProjectId = _activeHubProject!['id'].toString();
          await _loadChatWorkspace(_selectedChatProjectId!);
        }
      },
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: active ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Row(
          children: [
            Icon(icon, size: 14, color: active ? Colors.white : const Color(0xFF475569)),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? Colors.white : const Color(0xFF334155)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _kpiTile(String label, String val, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w700, color: Color(0xFF64748B))),
            const SizedBox(height: 3),
            Text(val, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: color)),
          ],
        ),
      ),
    );
  }

  Widget _navPill(int idx, String label, IconData icon) {
    final active = _tabIndex == idx;
    return InkWell(
      onTap: () => setState(() => _tabIndex = idx),
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: active ? _brandColor : Colors.white,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: active ? _brandColor : const Color(0xFFE2E8F0)),
        ),
        child: Row(
          children: [
            Icon(icon, size: 15, color: active ? Colors.white : const Color(0xFF475569)),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? Colors.white : const Color(0xFF334155)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProjectsTab() {
    if (_projects.isEmpty) {
      return const Center(child: Text('No projects assigned to you yet.'));
    }
    final orderedForest = _buildOrderedProjectForest();
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: orderedForest.length,
        itemBuilder: (_, i) {
          final entry = orderedForest[i];
          final p = entry['project'] as Map<String, dynamic>;
          final depth = (entry['depth'] as int?) ?? 0;
          final pid = p['id']?.toString() ?? '';
          final members = (p['members'] as List?) ?? [];
          final me = members.cast<Map<String, dynamic>?>().firstWhere((m) => m?['employeeId'] == widget.user.id, orElse: () => null);
          final subtreeEntries = _collectSubtreeProjects(pid);
          final subtreeIds = subtreeEntries
              .map((e) => (e['project'] as Map<String, dynamic>)['id']?.toString() ?? '')
              .where((id) => id.isNotEmpty)
              .toSet();
          final descendantCount = subtreeEntries.length > 1 ? subtreeEntries.length - 1 : 0;
          final directItems = _workItems.where((w) => w['projectId']?.toString() == pid).toList();
          final pItems = _workItems.where((w) => subtreeIds.contains(w['projectId']?.toString())).toList();
          final doneCount = pItems.where((w) => _isCompletedStatus(w['status'])).length;
          final pct = pItems.isNotEmpty ? (doneCount / pItems.length) : 0.0;
          final parentProj = _findProjectById(p['parentProjectId']?.toString());

          return Container(
            margin: EdgeInsets.only(bottom: 12, left: (depth.clamp(0, 3) * 12).toDouble()),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: depth > 0 ? const Color(0xFFFED7AA) : const Color(0xFFE2E8F0),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (parentProj != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      children: [
                        const Icon(Icons.subdirectory_arrow_right, size: 13, color: Color(0xFFEA580C)),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            'Sub-Project (L${depth + 1}) under ${parentProj['projectCode'] ?? ''} · ${parentProj['title'] ?? ''}',
                            style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Color(0xFFEA580C)),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                Row(
                  children: [
                    Text(
                      (p['projectCode'] ?? '').toString(),
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: _brandColor),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(6)),
                      child: Text(
                        (p['methodology'] ?? 'SCRUM').toString(),
                        style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF334155)),
                      ),
                    ),
                    if (descendantCount > 0) ...[
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEEF2FF),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: const Color(0xFFC7D2FE)),
                        ),
                        child: Text(
                          '$descendantCount sub-project${descendantCount == 1 ? '' : 's'}',
                          style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: Color(0xFF4338CA)),
                        ),
                      ),
                    ],
                    const Spacer(),
                    Text(
                      descendantCount > 0
                          ? '$doneCount/${pItems.length} in tree (${directItems.length} direct)'
                          : '$doneCount/${pItems.length} issues done',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF64748B)),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text((p['title'] ?? p['name'] ?? '').toString(), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                if (p['description'] != null && p['description'].toString().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(p['description'].toString(), style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)), maxLines: 2, overflow: TextOverflow.ellipsis),
                  ),
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(
                    value: pct,
                    minHeight: 6,
                    backgroundColor: const Color(0xFFF1F5F9),
                    color: _brandColor,
                  ),
                ),
                if (me != null) ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'My Deadline: ${me['targetCompletionDate'] ?? 'Not set'} · ${(me['slaStatus'] ?? 'ON_TRACK').toString().replaceAll('_', ' ')}',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
                        ),
                      ),
                      if (me['completedAt'] == null)
                        TextButton.icon(
                          onPressed: () => _markDeliverableDone(me['id'].toString()),
                          icon: const Icon(Icons.check_circle_outline, size: 15, color: Color(0xFF059669)),
                          label: const Text('Mark Done', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF059669))),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0F172A),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    icon: const Icon(Icons.open_in_new, size: 15),
                    label: Text(
                      descendantCount > 0
                          ? 'Open Project Hub & Grouped Tree (${pItems.length} Tasks)'
                          : 'Open Full Project Hub (Board, Sprints, Slack & Timesheets)',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    onPressed: () {
                      setState(() {
                        _activeHubProject = p;
                        _hubSubTab = 0;
                        _includeSubProjects = true;
                        _selectedChatProjectId = p['id'].toString();
                      });
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildBoardAndTasksTab({String? scopeProjectId}) {
    final subtreeEntries = scopeProjectId != null
        ? _collectSubtreeProjects(scopeProjectId)
        : const <Map<String, dynamic>>[];
    final hasSubtreeGroups = scopeProjectId != null && _includeSubProjects && subtreeEntries.length > 1;
    final activeScopeIds = scopeProjectId == null
        ? null
        : hasSubtreeGroups
            ? subtreeEntries
                .map((e) => (e['project'] as Map<String, dynamic>)['id']?.toString() ?? '')
                .where((id) => id.isNotEmpty)
                .toSet()
            : <String>{scopeProjectId};

    final scoped = _workItems.where((w) {
      if (activeScopeIds != null && !activeScopeIds.contains(w['projectId']?.toString())) return false;
      if (_taskStatusFilter != 'ALL' && w['status'] != _taskStatusFilter) return false;
      if (_taskSearch.trim().isNotEmpty) {
        final q = _taskSearch.trim().toLowerCase();
        final proj = _findProjectById(w['projectId']?.toString());
        final match = (w['title'] ?? '').toString().toLowerCase().contains(q) ||
            (w['itemKey'] ?? '').toString().toLowerCase().contains(q) ||
            (proj?['title'] ?? '').toString().toLowerCase().contains(q) ||
            (proj?['projectCode'] ?? '').toString().toLowerCase().contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  onChanged: (v) => setState(() => _taskSearch = v),
                  decoration: InputDecoration(
                    hintText: 'Search BEMS-XXX, title, sub-project...',
                    prefixIcon: const Icon(Icons.search, size: 18),
                    filled: true,
                    fillColor: Colors.white,
                    contentPadding: const EdgeInsets.symmetric(vertical: 8),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: true, icon: Icon(Icons.view_kanban, size: 16), label: Text('Board', style: TextStyle(fontSize: 11))),
                  ButtonSegment(value: false, icon: Icon(Icons.list, size: 16), label: Text('Tree List', style: TextStyle(fontSize: 11))),
                ],
                selected: {_boardView},
                onSelectionChanged: (s) => setState(() => _boardView = s.first),
              ),
            ],
          ),
        ),
        Expanded(
          child: _boardView
              ? ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.all(12),
                  itemCount: _boardColumns.length,
                  itemBuilder: (_, colIdx) {
                    final col = _boardColumns[colIdx];
                    final colItems = scoped.where((w) => (w['status'] ?? 'TODO') == col['key']).toList();
                    return Container(
                      width: 300,
                      margin: const EdgeInsets.only(right: 12),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(col['label']!, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                                child: Text('${colItems.length}', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Expanded(
                            child: colItems.isEmpty
                                ? const Center(child: Text('No issues', style: TextStyle(fontSize: 11.5, color: Color(0xFF94A3B8))))
                                : hasSubtreeGroups
                                    ? ListView(
                                        children: [
                                          for (final entry in subtreeEntries)
                                            ..._buildGroupedColumnSlice(entry, colItems, scopeProjectId),
                                        ],
                                      )
                                    : ListView.builder(
                                        itemCount: colItems.length,
                                        itemBuilder: (_, idx) => _buildRichIssueCard(colItems[idx], rootProjectId: scopeProjectId),
                                      ),
                          ),
                        ],
                      ),
                    );
                  },
                )
              : hasSubtreeGroups
                  ? ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        for (final entry in subtreeEntries)
                          _buildGroupedSubtreeSection(entry, scoped, scopeProjectId),
                      ],
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: scoped.length,
                      itemBuilder: (_, idx) => _buildRichIssueCard(scoped[idx], rootProjectId: scopeProjectId),
                    ),
        ),
      ],
    );
  }

  List<Widget> _buildGroupedColumnSlice(
    Map<String, dynamic> entry,
    List<dynamic> colItems,
    String? rootProjectId,
  ) {
    final proj = entry['project'] as Map<String, dynamic>;
    final depth = (entry['depth'] as int?) ?? 0;
    final pid = proj['id']?.toString() ?? '';
    final slice = colItems.where((w) => w['projectId']?.toString() == pid).toList();
    if (slice.isEmpty) return const [];
    return [
      Container(
        margin: const EdgeInsets.only(top: 4, bottom: 6),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(
          color: depth == 0 ? const Color(0xFFFFF7ED) : const Color(0xFFEEF2FF),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: depth == 0 ? const Color(0xFFFED7AA) : const Color(0xFFC7D2FE)),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                '${depth > 0 ? '↳ ' : ''}${proj['projectCode'] ?? ''} · ${proj['title'] ?? ''}',
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  color: depth == 0 ? const Color(0xFFC2410C) : const Color(0xFF3730A3),
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
            Text(
              '${slice.length}',
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w800,
                color: depth == 0 ? const Color(0xFFEA580C) : const Color(0xFF4338CA),
              ),
            ),
          ],
        ),
      ),
      ...slice.map((w) => _buildRichIssueCard(w, rootProjectId: rootProjectId, hideOriginBadge: true)),
    ];
  }

  Widget _buildGroupedSubtreeSection(
    Map<String, dynamic> entry,
    List<dynamic> scoped,
    String? rootProjectId,
  ) {
    final proj = entry['project'] as Map<String, dynamic>;
    final depth = (entry['depth'] as int?) ?? 0;
    final pid = proj['id']?.toString() ?? '';
    final slice = scoped.where((w) => w['projectId']?.toString() == pid).toList();
    final doneCount = slice.where((w) => _isCompletedStatus(w['status'])).length;

    return Container(
      margin: EdgeInsets.only(bottom: 14, left: (depth.clamp(0, 3) * 10).toDouble()),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: depth == 0 ? const Color(0xFFFED7AA) : const Color(0xFFE2E8F0),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: depth == 0 ? const Color(0xFFFFF7ED) : const Color(0xFFEEF2FF),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  depth == 0 ? 'MAIN PROJECT' : 'SUB-PROJECT · L${depth + 1}',
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    color: depth == 0 ? const Color(0xFFEA580C) : const Color(0xFF4338CA),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${proj['projectCode'] ?? ''} · ${proj['title'] ?? ''}',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Text(
                '$doneCount/${slice.length}',
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF64748B)),
              ),
              if (pid != rootProjectId) ...[
                const SizedBox(width: 6),
                InkWell(
                  onTap: () {
                    setState(() {
                      _activeHubProject = proj;
                      _hubSubTab = 0;
                      _includeSubProjects = true;
                      _selectedChatProjectId = pid;
                    });
                  },
                  child: const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                    child: Text(
                      'Open →',
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFFEA580C)),
                    ),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 8),
          if (slice.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 6),
              child: Text(
                'No matching direct tasks in this project.',
                style: TextStyle(fontSize: 11.5, color: Color(0xFF94A3B8)),
              ),
            )
          else
            ...slice.map((w) => _buildRichIssueCard(w, rootProjectId: rootProjectId, hideOriginBadge: true)),
        ],
      ),
    );
  }

  Widget _buildRichIssueCard(dynamic w, {String? rootProjectId, bool hideOriginBadge = false}) {
    final cf = _parseCustomFields(w);
    final prio = (w['priority'] ?? 'MEDIUM').toString().toUpperCase();
    final pColor = _priorityColor(prio);
    final originProject = !hideOriginBadge &&
            rootProjectId != null &&
            w['projectId']?.toString() != rootProjectId
        ? _findProjectById(w['projectId']?.toString())
        : null;
    return InkWell(
      onTap: () => _openIssueDetailSheet(w),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (originProject != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEEF2FF),
                    borderRadius: BorderRadius.circular(6),
                    border: Border.all(color: const Color(0xFFC7D2FE)),
                  ),
                  child: Text(
                    '↳ ${originProject['projectCode'] ?? ''} · ${originProject['title'] ?? ''}',
                    style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: Color(0xFF4338CA)),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            Row(
              children: [
                Text((w['itemKey'] ?? '').toString(), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: _brandColor)),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(4)),
                  child: Text((w['itemType'] ?? 'TASK').toString(), style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800)),
                ),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: pColor.withOpacity(0.1), borderRadius: BorderRadius.circular(4)),
                  child: Text(prio, style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: pColor)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text((w['title'] ?? '').toString(), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
            if (cf['storyWant'] != null && cf['storyWant'].toString().isNotEmpty) ...[
              const SizedBox(height: 6),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF7ED),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: const Color(0xFFFED7AA)),
                ),
                child: Text(
                  'As a ${cf['storyRole'] ?? 'user'}, I want ${cf['storyWant']}...',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF7C2D12)),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ] else if (w['description'] != null && w['description'].toString().isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                w['description'].toString(),
                style: const TextStyle(fontSize: 11.5, color: Color(0xFF64748B)),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
            const SizedBox(height: 8),
            Row(
              children: [
                if (w['dueDate'] != null)
                  Text('Due ${w['dueDate']}', style: const TextStyle(fontSize: 10.5, color: Color(0xFF64748B))),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFF8FAFC), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFE2E8F0))),
                  child: Text('${w['storyPoints'] ?? 3} pts', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700)),
                ),
                const SizedBox(width: 6),
                DropdownButton<String>(
                  value: _boardColumns.any((c) => c['key'] == w['status']) ? w['status'].toString() : 'TODO',
                  isDense: true,
                  underline: const SizedBox(),
                  style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                  items: _boardColumns.map((c) => DropdownMenuItem(value: c['key'], child: Text(c['label']!))).toList(),
                  onChanged: (next) {
                    if (next != null) _updateTaskPatch(w['id'].toString(), {'status': next});
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMilestonesAndSprintsTab(String projectId) {
    final subtreeEntries = _collectSubtreeProjects(projectId);
    final scopeIds = _includeSubProjects && subtreeEntries.length > 1
        ? subtreeEntries
            .map((e) => (e['project'] as Map<String, dynamic>)['id']?.toString() ?? '')
            .where((id) => id.isNotEmpty)
            .toSet()
        : <String>{projectId};
    final pMilestones = _milestones.where((m) => scopeIds.contains(m['projectId']?.toString())).toList();
    final pSprints = _sprints.where((s) => scopeIds.contains(s['projectId']?.toString())).toList();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Sprints & Cycles', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        if (pSprints.isEmpty)
          const Text('No sprints created for this project yet.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B)))
        else
          ...pSprints.map((s) {
            final spProj = s['projectId']?.toString() != projectId ? _findProjectById(s['projectId']?.toString()) : null;
            return Card(
              child: ListTile(
                title: Text(
                  '${spProj != null ? '[${spProj['projectCode'] ?? spProj['title']}] ' : ''}${s['name']} (${s['status']})',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text('${s['startDate'] ?? ''} → ${s['endDate'] ?? ''} · Capacity: ${s['capacityPoints'] ?? 40} pts', style: const TextStyle(fontSize: 11.5)),
              ),
            );
          }),
        const SizedBox(height: 16),
        const Text('Milestones & Stage Gates', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        if (pMilestones.isEmpty)
          const Text('No milestones defined yet.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B)))
        else
          ...pMilestones.map((m) {
            final msProj = m['projectId']?.toString() != projectId ? _findProjectById(m['projectId']?.toString()) : null;
            return Card(
              child: ListTile(
                title: Text(
                  '${msProj != null ? '[${msProj['projectCode'] ?? msProj['title']}] ' : ''}${m['title']} (${m['status']})',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text('Weight: ${m['weightPercent'] ?? 0}% · Due: ${m['dueDate'] ?? '—'}', style: const TextStyle(fontSize: 11.5)),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildTimesheetsTab({String? scopeProjectId}) {
    final entries = _timeEntries.where((t) {
      if (t['employeeId'] != widget.user.id) return false;
      if (scopeProjectId != null && t['projectId'] != scopeProjectId) return false;
      return true;
    }).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE2E8F0))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Log Project Hours', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              if (scopeProjectId == null && _projects.isNotEmpty)
                DropdownButtonFormField<String>(
                  value: _timeProjectId ?? _projects.first['id'].toString(),
                  decoration: const InputDecoration(labelText: 'Project', border: OutlineInputBorder(), isDense: true),
                  items: _projects.map<DropdownMenuItem<String>>((p) {
                    return DropdownMenuItem(value: p['id'].toString(), child: Text('${p['projectCode']} · ${p['title'] ?? p['name']}'));
                  }).toList(),
                  onChanged: (v) => setState(() => _timeProjectId = v),
                ),
              const SizedBox(height: 10),
              Row(
                children: [
                  SizedBox(
                    width: 100,
                    child: TextField(
                      controller: _timeHoursCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Hours', border: OutlineInputBorder(), isDense: true),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _timeDescCtrl,
                      decoration: const InputDecoration(labelText: 'Work Summary', border: OutlineInputBorder(), isDense: true),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: _brandColor, foregroundColor: Colors.white),
                  onPressed: _savingTime
                      ? null
                      : () async {
                          final pid = scopeProjectId ?? _timeProjectId ?? _projects.first['id']?.toString();
                          final hrs = double.tryParse(_timeHoursCtrl.text.trim()) ?? 0;
                          if (pid == null || hrs <= 0 || _timeDescCtrl.text.trim().isEmpty) return;
                          setState(() => _savingTime = true);
                          try {
                            await StaffApiService.logProjectTimeEntry(
                              employeeId: widget.user.id,
                              projectId: pid,
                              workItemId: _timeWorkItemId,
                              workDate: DateTime.now().toIso8601String().split('T').first,
                              hours: hrs,
                              description: _timeDescCtrl.text.trim(),
                              token: widget.user.token,
                            );
                            _timeDescCtrl.clear();
                            await _loadData();
                          } finally {
                            if (mounted) setState(() => _savingTime = false);
                          }
                        },
                  child: Text(_savingTime ? 'Logging...' : '+ Log Hours'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Text('My Logged Timesheets (${entries.length})', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        ...entries.map((te) => Card(
              child: ListTile(
                title: Text(te['description']?.toString() ?? '', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                subtitle: Text('${te['workDate']} · ${te['approvalStatus'] ?? 'PENDING'}', style: const TextStyle(fontSize: 11.5)),
                trailing: Text('${te['hours']}h', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: _brandColor)),
              ),
            )),
      ],
    );
  }

  Widget _buildSlackChatTab() {
    if (_projects.isEmpty) return const Center(child: Text('No projects available.'));
    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _selectedChatProjectId,
                      decoration: const InputDecoration(labelText: 'Project Workspace', border: OutlineInputBorder(), isDense: true),
                      items: _projects.map<DropdownMenuItem<String>>((p) {
                        return DropdownMenuItem(value: p['id'].toString(), child: Text('${p['projectCode']} · ${p['title'] ?? p['name']}', overflow: TextOverflow.ellipsis));
                      }).toList(),
                      onChanged: (v) {
                        if (v != null) {
                          setState(() {
                            _selectedChatProjectId = v;
                            _activeChannelId = null;
                          });
                          _loadChatWorkspace(v);
                        }
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _chatChannels.any((c) => c['id'] == _activeChannelId) ? _activeChannelId : null,
                      decoration: const InputDecoration(labelText: 'Loop / Channel', border: OutlineInputBorder(), isDense: true),
                      items: _chatChannels.map<DropdownMenuItem<String>>((c) {
                        final type = (c['channelType'] ?? '').toString();
                        final prefix = type == 'ISSUE_LOOP' ? '🎯 ' : type == 'SUBPROJECT_LOOP' ? '📂 ' : type == 'DIRECT_MESSAGE' ? '💬 ' : '# ';
                        return DropdownMenuItem(value: c['id'].toString(), child: Text('$prefix${c['name']}', overflow: TextOverflow.ellipsis));
                      }).toList(),
                      onChanged: (v) {
                        if (v != null && _selectedChatProjectId != null) {
                          _loadChatWorkspace(_selectedChatProjectId!, channelId: v);
                        }
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  const Text('Send To:', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
                  const SizedBox(width: 6),
                  ChoiceChip(
                    label: Text('All Involved (${_involvedParticipants.length})', style: const TextStyle(fontSize: 11)),
                    selected: _chatTargetMode == 'ALL_INVOLVED',
                    onSelected: (_) => setState(() => _chatTargetMode = 'ALL_INVOLVED'),
                  ),
                  const SizedBox(width: 6),
                  ChoiceChip(
                    label: Text('Specific Person(s) (${_selectedRecipientIds.length})', style: const TextStyle(fontSize: 11)),
                    selected: _chatTargetMode == 'SPECIFIC_PEOPLE',
                    onSelected: (_) => setState(() => _chatTargetMode = 'SPECIFIC_PEOPLE'),
                  ),
                ],
              ),
              if (_chatTargetMode == 'SPECIFIC_PEOPLE')
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.only(top: 6),
                  child: Row(
                    children: _involvedParticipants.map((p) {
                      final pid = p['id'].toString();
                      final sel = _selectedRecipientIds.contains(pid);
                      return Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: FilterChip(
                          label: Text('${p['legalName']}', style: const TextStyle(fontSize: 11)),
                          selected: sel,
                          onSelected: (v) => setState(() {
                            if (v) {
                              _selectedRecipientIds.add(pid);
                            } else {
                              _selectedRecipientIds.remove(pid);
                            }
                          }),
                        ),
                      );
                    }).toList(),
                  ),
                ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: _loadingChat
              ? const Center(child: CircularProgressIndicator())
              : _chatMessages.isEmpty
                  ? const Center(child: Text('Start the conversation or run /task, /bug, /standup.', style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B))))
                  : ListView.builder(
                      padding: const EdgeInsets.all(14),
                      itemCount: _chatMessages.length,
                      itemBuilder: (_, i) {
                        final m = _chatMessages[i];
                        final author = m['author']?['legalName']?.toString() ?? 'Staff';
                        return Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(author, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: _brandColor)),
                              const SizedBox(height: 4),
                              Text((m['body'] ?? '').toString(), style: const TextStyle(fontSize: 13, color: Color(0xFF0F172A))),
                            ],
                          ),
                        );
                      },
                    ),
        ),
        Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _chatCtrl,
                  decoration: InputDecoration(
                    hintText: 'Message loop or type /task, /bug, /standup...',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: _brandColor, foregroundColor: Colors.white),
                onPressed: _sendingChat ? null : _sendSlackMessage,
                child: Text(_sendingChat ? '...' : 'Send'),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildHandoverAndVaultTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (_projects.isNotEmpty)
          DropdownButtonFormField<String>(
            value: _handoverProjectId ?? _projects.first['id'].toString(),
            decoration: const InputDecoration(labelText: 'Target Project', border: OutlineInputBorder(), fillColor: Colors.white, filled: true, isDense: true),
            items: _projects.map<DropdownMenuItem<String>>((p) {
              return DropdownMenuItem(value: p['id'].toString(), child: Text('${p['projectCode']} · ${p['title'] ?? p['name']}'));
            }).toList(),
            onChanged: (v) => setState(() => _handoverProjectId = v),
          ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE2E8F0))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Submit Project Tool, Login Credential & Subscription (Admin-Only Vault)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              TextField(controller: _toolNameCtrl, decoration: const InputDecoration(labelText: 'Tool / Platform (e.g. AWS, Vercel, GitHub)', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              TextField(controller: _toolUrlCtrl, decoration: const InputDecoration(labelText: 'Login / Console URL', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(child: TextField(controller: _toolUserCtrl, decoration: const InputDecoration(labelText: 'Username / Email', border: OutlineInputBorder(), isDense: true))),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: _toolSecretCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password / API Key', border: OutlineInputBorder(), isDense: true))),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(child: TextField(controller: _toolCostCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Subscription Cost (₦)', border: OutlineInputBorder(), isDense: true))),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: _toolNotesCtrl, decoration: const InputDecoration(labelText: '2FA / Recovery Notes', border: OutlineInputBorder(), isDense: true))),
                ],
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: _brandColor, foregroundColor: Colors.white),
                  onPressed: _submittingHandover
                      ? null
                      : () async {
                          final pid = _handoverProjectId ?? _projects.first['id']?.toString();
                          if (pid == null || _toolNameCtrl.text.trim().isEmpty || _toolUserCtrl.text.trim().isEmpty || _toolSecretCtrl.text.trim().isEmpty) return;
                          setState(() => _submittingHandover = true);
                          try {
                            await StaffApiService.submitProjectCredential(
                              employeeId: widget.user.id,
                              projectId: pid,
                              toolName: _toolNameCtrl.text.trim(),
                              category: _toolCategory,
                              environment: _toolEnv,
                              loginUrl: _toolUrlCtrl.text.trim(),
                              username: _toolUserCtrl.text.trim(),
                              secret: _toolSecretCtrl.text.trim(),
                              costNgn: double.tryParse(_toolCostCtrl.text.trim()) ?? 0,
                              notes: _toolNotesCtrl.text.trim(),
                              token: widget.user.token,
                            );
                            _toolNameCtrl.clear();
                            _toolUrlCtrl.clear();
                            _toolUserCtrl.clear();
                            _toolSecretCtrl.clear();
                            _toolCostCtrl.clear();
                            _toolNotesCtrl.clear();
                            if (!mounted) return;
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Encrypted credential saved to Admin Vault!')));
                            await _loadData();
                          } finally {
                            if (mounted) setState(() => _submittingHandover = false);
                          }
                        },
                  child: const Text('Save to Admin-Only Encrypted Vault'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE2E8F0))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Submit Documentation & Technologies Used', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              TextField(controller: _docTitleCtrl, decoration: const InputDecoration(labelText: 'Documentation Title', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              TextField(controller: _docUrlCtrl, decoration: const InputDecoration(labelText: 'External Doc / Repo Link', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              TextField(controller: _techCtrl, decoration: const InputDecoration(labelText: 'Technologies Used (comma-separated)', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              TextField(controller: _docSummaryCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Handover Summary & Runbook Notes', border: OutlineInputBorder())),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0F172A), foregroundColor: Colors.white),
                  onPressed: _submittingHandover
                      ? null
                      : () async {
                          final pid = _handoverProjectId ?? _projects.first['id']?.toString();
                          if (pid == null || _docSummaryCtrl.text.trim().isEmpty) return;
                          setState(() => _submittingHandover = true);
                          try {
                            await StaffApiService.submitProjectHandover(
                              employeeId: widget.user.id,
                              projectId: pid,
                              summary: _docSummaryCtrl.text.trim(),
                              deliverables: _docTitleCtrl.text.trim().isNotEmpty ? _docTitleCtrl.text.trim() : 'Technical Handover',
                              technologies: _techCtrl.text.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList(),
                              documentationUrl: _docUrlCtrl.text.trim(),
                              token: widget.user.token,
                            );
                            _docTitleCtrl.clear();
                            _docUrlCtrl.clear();
                            _docSummaryCtrl.clear();
                            if (!mounted) return;
                            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Documentation & tech stack submitted!')));
                            await _loadData();
                          } finally {
                            if (mounted) setState(() => _submittingHandover = false);
                          }
                        },
                  child: const Text('Submit Documentation & Tech Stack'),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
