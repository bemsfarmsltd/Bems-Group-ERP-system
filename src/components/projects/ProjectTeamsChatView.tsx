'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  BarChart2,
  Bold,
  Bookmark,
  Bug,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code,
  Crown,
  DollarSign,
  Edit3,
  ExternalLink,
  FileText,
  Flame,
  FolderTree,
  Hash,
  Headphones,
  Italic,
  ListChecks,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { AssigneeAvatarChip } from '@/components/projects/pmUiPrimitives';
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProjectTeamsChatViewProps {
  projects: any[];
  departments: Array<{ id: string; name: string }>;
  workItems: any[];
  actor: { id: string; legalName: string; role: string };
  isExecutive: boolean;
  actorPermissions?: ProjectActorLike | null;
  initialProjectId?: string;
  onRefreshWorkspace?: () => Promise<void>;
}

const QUICK_EMOJIS = ['👍', '🚀', '✅', '🔥', '👀', '❤️', '🎯', '🙌'];

const SLASH_COMMANDS = [
  {
    cmd: '/task',
    sample: '/task HIGH Implement offline biometric queue sync',
    label: 'Create Tracked Board Task',
    desc: 'Creates a BEMS-XXX task on the board + interactive status card in chat',
  },
  {
    cmd: '/bug',
    sample: '/bug Critical timeout on payment webhook callback',
    label: 'Raise Urgent / Critical Bug',
    desc: 'Creates an URGENT bug ticket + dedicated Issue Chat Loop',
  },
  {
    cmd: '/fund',
    sample: '/fund 125000 Cloud Server & Database Cluster Upgrade',
    label: 'Raise Project Fund Request',
    desc: 'Submits a live Finance ExpenditureRequest under this project budget',
  },
  {
    cmd: '/poll',
    sample: '/poll "Approve v1.4 Production Release?" "Approve & Deploy" "Hold for QA" "Discuss in Huddle"',
    label: 'Launch Live Team Poll',
    desc: 'Posts an interactive real-time voting card in the channel',
  },
  {
    cmd: '/standup',
    sample: '/standup Yesterday: Completed API endpoints | Today: Running QA suite | Blockers: None',
    label: 'Post Daily Standup Check-In',
    desc: 'Logs a structured agile standup card in the channel',
  },
];

function parseChannelMeta(raw?: string | null): Record<string, any> {
  if (!raw) return {};
  try {
    const p = JSON.parse(raw);
    return typeof p === 'object' && p !== null ? p : { topic: String(raw) };
  } catch {
    return { topic: String(raw) };
  }
}

export default function ProjectTeamsChatView({
  projects,
  departments,
  workItems: propWorkItems,
  actor,
  isExecutive,
  actorPermissions,
  initialProjectId,
  onRefreshWorkspace,
}: ProjectTeamsChatViewProps) {
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canPostMessage = can('project_chat', 'post_message');
  const canOpenDm = can('project_chat', 'open_dm_issue_loop');
  const canCreateChannel = can('project_chat', 'create_dept_channel');
  const canPinMessage = can('project_chat', 'pin_message');
  const canEditCanvas = can('project_chat', 'edit_channel_canvas');
  const canToggleHuddle = can('project_chat', 'toggle_huddle');
  const canRunSlash = can('project_chat', 'run_slash_commands');
  const canMoveIssueStage = can('issues', 'move_stage') || can('issues', 'create_edit_issue');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || projects[0]?.id || ''
  );
  const [channels, setChannels] = useState<any[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [messages, setMessages] = useState<any[]>([]);
  const [allProjectMessages, setAllProjectMessages] = useState<any[]>([]);
  const [subProjects, setSubProjects] = useState<any[]>([]);
  const [liveWorkItems, setLiveWorkItems] = useState<any[]>([]);
  const [involvedParticipants, setInvolvedParticipants] = useState<
    Array<{ id: string; legalName: string; jobTitle: string; badge: string }>
  >([]);
  const [allStaff, setAllStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Top Slack View Mode: 'stream' | 'threads' | 'mentions' | 'pinned' | 'files' | 'canvas'
  const [slackView, setSlackView] = useState<'stream' | 'threads' | 'mentions' | 'pinned' | 'files' | 'canvas'>('stream');

  // Left Sidebar Search & Collapsible Loop Sections
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [msgSearch, setMsgSearch] = useState('');
  const [openGroups, setOpenGroups] = useState({
    projectChannels: true,
    subProjectLoops: true,
    issueLoops: true,
    directMessages: true,
  });

  // Recipient Scope Targeting ('ALL_INVOLVED' vs 'SPECIFIC_PEOPLE')
  const [targetMode, setTargetMode] = useState<'ALL_INVOLVED' | 'SPECIFIC_PEOPLE'>('ALL_INVOLVED');
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [alsoSendDm, setAlsoSendDm] = useState(true);

  // Composer State
  const [draft, setDraft] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [linkedWorkItemId, setLinkedWorkItemId] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{ title: string; fileUrl: string; assetKind: string }>
  >([]);
  const [sending, setSending] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Approve & Proceed\nNeeds Revision\nDiscuss in Huddle');

  // Voice Note Recorder State
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<any>(null);

  // Message Editing & Bookmarks
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);

  // Right Drawer: Thread or Channel Canvas or Live Huddle
  const [threadRootId, setThreadRootId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState('');
  const [showHuddleEmbed, setShowHuddleEmbed] = useState(false);
  const [canvasDraft, setCanvasDraft] = useState('');
  const [savingCanvas, setSavingCanvas] = useState(false);

  // Create Channel Modal
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [newChanName, setNewChanName] = useState('');
  const [newChanDeptId, setNewChanDeptId] = useState('');
  const [newChanType, setNewChanType] = useState('DEPARTMENT');
  const [newChanDesc, setNewChanDesc] = useState('');
  const [newChanPrivate, setNewChanPrivate] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId]
  );

  const activeChannelMeta = useMemo(
    () => parseChannelMeta(activeChannel?.description),
    [activeChannel?.description]
  );

  const workItems = useMemo(
    () => (liveWorkItems.length > 0 ? liveWorkItems : propWorkItems.filter((w) => w.projectId === activeProject?.id)),
    [liveWorkItems, propWorkItems, activeProject?.id]
  );

  const activeIssueForLoop = useMemo(() => {
    if (activeChannel?.channelType !== 'ISSUE_LOOP') return null;
    return (
      workItems.find((w) => w.id === activeChannelMeta.workItemId || w.itemKey === activeChannelMeta.itemKey) || null
    );
  }, [activeChannel, activeChannelMeta, workItems]);

  const activeSubProjectForLoop = useMemo(() => {
    if (activeChannel?.channelType !== 'SUBPROJECT_LOOP') return null;
    return subProjects.find((sp) => sp.id === activeChannelMeta.subProjectId) || null;
  }, [activeChannel, activeChannelMeta, subProjects]);

  const fetchChat = useCallback(async (projId: string, chanId?: string, silent = false) => {
    if (!projId) return;
    if (!silent) setLoading(true);
    try {
      const qs = new URLSearchParams({ projectId: projId });
      if (chanId) qs.set('channelId', chanId);
      const res = await fetch(`/api/projects/chat?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) {
        setChannels(json.channels || []);
        const nextChanId =
          chanId && (json.channels || []).some((c: any) => c.id === chanId)
            ? chanId
            : json.activeChannelId || json.channels?.[0]?.id || '';
        setActiveChannelId(nextChanId);
        setMessages(json.messages || []);
        setAllProjectMessages(json.allProjectMessages || []);
        setSubProjects(json.subProjects || []);
        if (json.workItems) setLiveWorkItems(json.workItems);
        setInvolvedParticipants(json.involvedParticipants || []);
        setAllStaff(json.allStaff || []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeProject?.id) {
      void fetchChat(activeProject.id);
      setThreadRootId(null);
    }
  }, [activeProject?.id, fetchChat]);

  useEffect(() => {
    setCanvasDraft(
      activeChannelMeta.canvasMarkdown ||
        `# #${activeChannel?.name || 'general'} Collaborative Canvas\n\n- Document key decisions, links, checklists, and sprint notes here.`
    );
  }, [activeChannel?.id, activeChannel?.name, activeChannelMeta.canvasMarkdown]);

  useEffect(() => {
    if (!activeProject?.id || !activeChannelId) return;
    const timer = setInterval(() => {
      void fetchChat(activeProject.id, activeChannelId, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeProject?.id, activeChannelId, fetchChat]);

  // Categorized Channel Loops for the Left Sidebar
  const categorizedChannels = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    const match = (c: any) => !q || String(c.name || '').toLowerCase().includes(q) || String(c.slug || '').toLowerCase().includes(q);
    return {
      projectChannels: channels.filter(
        (c) => !['SUBPROJECT_LOOP', 'ISSUE_LOOP', 'DIRECT_MESSAGE'].includes(c.channelType) && match(c)
      ),
      subProjectLoops: channels.filter((c) => c.channelType === 'SUBPROJECT_LOOP' && match(c)),
      issueLoops: channels.filter((c) => c.channelType === 'ISSUE_LOOP' && match(c)),
      directMessages: channels.filter((c) => c.channelType === 'DIRECT_MESSAGE' && match(c)),
    };
  }, [channels, sidebarSearch]);

  const rootMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return messages
      .filter((m) => !m.parentMessageId)
      .filter((m) => !q || String(m.body || '').toLowerCase().includes(q) || String(m.author?.legalName || '').toLowerCase().includes(q));
  }, [messages, msgSearch]);

  const pinnedMessages = useMemo(() => rootMessages.filter((m) => m.isPinned), [rootMessages]);
  const threadRoot = useMemo(() => rootMessages.find((m) => m.id === threadRootId) || null, [rootMessages, threadRootId]);
  const threadReplies = useMemo(() => messages.filter((m) => m.parentMessageId === threadRootId), [messages, threadRootId]);

  const scopeLabel = useMemo(() => {
    if (activeChannel?.channelType === 'ISSUE_LOOP') {
      return `Issue ${activeChannelMeta.itemKey || activeChannel.name}`;
    }
    if (activeChannel?.channelType === 'SUBPROJECT_LOOP') {
      return `Sub-Project ${activeChannelMeta.subProjectCode || activeChannel.name}`;
    }
    if (activeChannel?.channelType === 'DIRECT_MESSAGE') {
      return `Direct Message (${activeChannel.name})`;
    }
    return `Project ${activeProject?.projectCode || ''}`;
  }, [activeChannel, activeChannelMeta, activeProject?.projectCode]);

  const handleSelectChannel = (chanId: string) => {
    setActiveChannelId(chanId);
    setSlackView('stream');
    setThreadRootId(null);
    setTargetMode('ALL_INVOLVED');
    setSelectedRecipientIds([]);
    if (activeProject?.id) {
      void fetchChat(activeProject.id, chanId);
    }
  };

  const handleOpenOrCreateDm = async (targetEmployeeId: string) => {
    if (!activeProject?.id || !targetEmployeeId) return;
    const res = await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'OPEN_OR_CREATE_DM',
        projectId: activeProject.id,
        targetEmployeeId,
      }),
    });
    const json = await res.json();
    if (res.ok && json.channel) {
      await fetchChat(activeProject.id, json.channel.id);
      setSlackView('stream');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject?.id || !newChanName.trim()) return;
    const res = await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_CHANNEL',
        projectId: activeProject.id,
        name: newChanName.trim(),
        departmentId: newChanDeptId || null,
        channelType: newChanType,
        description: newChanDesc.trim() || null,
        isPrivate: newChanPrivate,
      }),
    });
    const json = await res.json();
    if (res.ok && json.channel) {
      setShowNewChannel(false);
      setNewChanName('');
      setNewChanDeptId('');
      setNewChanDesc('');
      setNewChanPrivate(false);
      await fetchChat(activeProject.id, json.channel.id);
    }
  };

  const handleUploadChatFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeProject?.id) return;
    const fd = new FormData();
    fd.append('projectId', activeProject.id);
    fd.append('title', file.name);
    fd.append('category', 'FIELD_MEDIA');
    fd.append('file', file);
    const res = await fetch('/api/projects/attachments', { method: 'POST', body: fd });
    const json = await res.json();
    if (res.ok && json.document) {
      setPendingAttachments((prev) => [
        ...prev,
        {
          title: json.document.title,
          fileUrl: json.document.fileUrl,
          assetKind: json.document.assetKind,
        },
      ]);
    }
    e.target.value = '';
  };

  // Built-in Browser Voice Note Recorder
  const handleToggleVoiceRecording = async () => {
    if (isRecordingAudio) {
      mediaRecorderRef.current?.stop();
      setIsRecordingAudio(false);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice-note-${Date.now()}.webm`, { type: 'audio/webm' });
        if (activeProject?.id) {
          const fd = new FormData();
          fd.append('projectId', activeProject.id);
          fd.append('title', `🎤 Voice Note (${recordingSeconds}s)`);
          fd.append('category', 'FIELD_MEDIA');
          fd.append('file', file);
          const res = await fetch('/api/projects/attachments', { method: 'POST', body: fd });
          const json = await res.json();
          if (res.ok && json.document) {
            setPendingAttachments((prev) => [
              ...prev,
              {
                title: json.document.title,
                fileUrl: json.document.fileUrl,
                assetKind: 'AUDIO_VOICE_NOTE',
              },
            ]);
          }
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setIsRecordingAudio(true);
      recordTimerRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch {
      alert('Microphone permission is required to record a voice note.');
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, parentMessageId?: string) => {
    if (e) e.preventDefault();
    const rawText = (parentMessageId ? threadDraft : draft).trim();
    if (!rawText && pendingAttachments.length === 0) return;
    if (!activeProject?.id || !activeChannel?.id) return;

    const targetPeople =
      targetMode === 'SPECIFIC_PEOPLE'
        ? selectedRecipientIds
            .map((id) => involvedParticipants.find((p) => p.id === id) || allStaff.find((s) => s.id === id))
            .filter(Boolean)
            .map((p: any) => ({ id: p.id, legalName: p.legalName }))
        : [];

    const mentionPrefix =
      !parentMessageId && targetMode === 'SPECIFIC_PEOPLE' && targetPeople.length > 0
        ? `**[Directed to ${targetPeople.map((p) => `@${p.legalName}`).join(', ')}]** `
        : '';

    setSending(true);
    try {
      const res = await fetch('/api/projects/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_MESSAGE',
          projectId: activeProject.id,
          channelId: activeChannel.id,
          parentMessageId: parentMessageId || null,
          body: `${mentionPrefix}${rawText || 'Shared attachment'}`,
          isAnnouncement: parentMessageId ? false : isAnnouncement,
          linkedWorkItemId: parentMessageId ? null : linkedWorkItemId || null,
          attachments: parentMessageId ? [] : pendingAttachments,
          targetMode: parentMessageId ? 'ALL_INVOLVED' : targetMode,
          targetPeople,
          alsoSendDm: !parentMessageId && targetMode === 'SPECIFIC_PEOPLE' && alsoSendDm,
          scopeBroadcastLabel:
            !parentMessageId && targetMode === 'ALL_INVOLVED'
              ? `All Involved in ${scopeLabel} (${involvedParticipants.length})`
              : undefined,
        }),
      });
      if (res.ok) {
        if (parentMessageId) {
          setThreadDraft('');
        } else {
          setDraft('');
          setIsAnnouncement(false);
          setLinkedWorkItemId('');
          setPendingAttachments([]);
          setShowSlashMenu(false);
        }
        await fetchChat(activeProject.id, activeChannel.id, true);
        if (onRefreshWorkspace) void onRefreshWorkspace();
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
    } finally {
      setSending(false);
    }
  };

  const handleLaunchPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pollQuestion.trim() || !activeProject?.id || !activeChannel?.id) return;
    const options = pollOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length < 2) return;
    setSending(true);
    try {
      await fetch('/api/projects/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'EXECUTE_SLASH_COMMAND',
          projectId: activeProject.id,
          channelId: activeChannel.id,
          command: '/poll',
          question: pollQuestion.trim(),
          options,
        }),
      });
      setShowPollModal(false);
      setPollQuestion('');
      await fetchChat(activeProject.id, activeChannel.id, true);
    } finally {
      setSending(false);
    }
  };

  const handleVotePoll = async (messageId: string, optionId: string) => {
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'VOTE_POLL', messageId, optionId }),
    });
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
  };

  const handlePatchIssueFromChat = async (workItemId: string, patch: Record<string, any>) => {
    await fetch('/api/projects/work-items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: workItemId, ...patch }),
    });
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
    if (onRefreshWorkspace) void onRefreshWorkspace();
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'TOGGLE_REACTION', messageId, emoji }),
    });
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
  };

  const handleTogglePin = async (messageId: string) => {
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'TOGGLE_PIN', messageId }),
    });
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
  };

  const handleSaveEditMessage = async (messageId: string) => {
    if (!editingBody.trim()) return;
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'EDIT_MESSAGE', messageId, body: editingBody.trim() }),
    });
    setEditingMsgId(null);
    setEditingBody('');
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
  };

  const handleConvertToIssue = async (msg: any, itemType = 'TASK') => {
    if (!activeProject?.id || !activeChannel?.id) return;
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'EXECUTE_SLASH_COMMAND',
        projectId: activeProject.id,
        channelId: activeChannel.id,
        command: `${itemType === 'BUG' ? '/bug' : '/task'} ${msg.body.replace(/\*\*/g, '').slice(0, 110)}`,
      }),
    });
    await fetchChat(activeProject.id, activeChannel.id, true);
    if (onRefreshWorkspace) void onRefreshWorkspace();
  };

  const handleDeleteMessage = async (messageId: string) => {
    await fetch(`/api/projects/chat?messageId=${encodeURIComponent(messageId)}`, {
      method: 'DELETE',
    });
    if (activeProject?.id && activeChannel?.id) {
      await fetchChat(activeProject.id, activeChannel.id, true);
    }
  };

  const handleToggleHuddle = async (nextActive: boolean) => {
    if (!activeChannel?.id || !activeProject?.id) return;
    await fetch('/api/projects/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'TOGGLE_HUDDLE',
        channelId: activeChannel.id,
        active: nextActive,
      }),
    });
    setShowHuddleEmbed(nextActive);
    await fetchChat(activeProject.id, activeChannel.id, true);
  };

  const handleSaveCanvas = async () => {
    if (!activeChannel?.id || !activeProject?.id) return;
    setSavingCanvas(true);
    try {
      await fetch('/api/projects/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_CHANNEL_CANVAS',
          channelId: activeChannel.id,
          canvasMarkdown: canvasDraft,
        }),
      });
      await fetchChat(activeProject.id, activeChannel.id, true);
    } finally {
      setSavingCanvas(false);
    }
  };

  const insertFormat = (prefix: string, suffix = prefix) => {
    setDraft((prev) => `${prev}${prefix}text${suffix} `);
  };

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Create or join a project to open its BEMS Slack Communications &amp; Execution Loops.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col lg:flex-row h-[calc(100vh-230px)] min-h-[540px]">
      {/* =====================================================================
          LEFT SLACK SIDEBAR: PROJECT, SUB-PROJECT LOOPS, ISSUE LOOPS & 1-ON-1 DMs
         ===================================================================== */}
      <aside className="w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-[#f8fafc] flex flex-col">
        {/* Top Project Workspace Switcher */}
        <div className="p-3.5 border-b border-slate-200 bg-white space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600 flex items-center gap-1">
              <Sparkles className="h-3 w-3" /> BEMS Slack Workspace
            </span>
            {canCreateChannel && (
            <button
              type="button"
              onClick={() => setShowNewChannel(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-3 w-3" /> Channel
            </button>
            )}
          </div>
          <select
            value={activeProject?.id || ''}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-extrabold text-slate-900 focus:border-orange-400 focus:outline-none"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.projectCode} · {p.title}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Jump to #channel, BEMS-101, or person..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs focus:bg-white focus:border-orange-300 outline-none"
            />
          </div>
        </div>

        {/* 6 Slack Smart Views Strip */}
        <div className="px-2.5 py-2 border-b border-slate-200 bg-white grid grid-cols-3 gap-1 text-[11px] font-bold">
          {(
            [
              ['stream', 'Messages', MessageSquare],
              ['threads', 'Threads', ListChecks],
              ['mentions', '@Mentions', AtSign],
              ['pinned', 'Pinned', Pin],
              ['files', 'Files', Paperclip],
              ['canvas', 'Canvas', FileText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSlackView(id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 transition ${
                slackView === id
                  ? 'bg-orange-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Hierarchical Loops List */}
        <div className="p-2.5 flex-1 overflow-y-auto space-y-3.5 text-xs">
          {/* 1. PROJECT & DEPARTMENT CHANNELS */}
          <div>
            <div className="flex items-center justify-between px-1.5 mb-1">
              <button
                type="button"
                onClick={() => setOpenGroups((p) => ({ ...p, projectChannels: !p.projectChannels }))}
                className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 hover:text-slate-900"
              >
                {openGroups.projectChannels ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Project Channels ({categorizedChannels.projectChannels.length})
              </button>
              {canCreateChannel && (
              <button
                type="button"
                onClick={() => setShowNewChannel(true)}
                className="text-slate-400 hover:text-orange-600"
                title="Create Project / Department Channel"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              )}
            </div>
            {openGroups.projectChannels && (
              <div className="space-y-0.5">
                {categorizedChannels.projectChannels.map((ch) => {
                  const active = ch.id === activeChannel?.id;
                  const meta = parseChannelMeta(ch.description);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSelectChannel(ch.id)}
                      className={`w-full text-left rounded-xl px-2.5 py-1.5 transition flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-slate-900 text-white font-bold shadow-2xs'
                          : 'text-slate-700 hover:bg-white hover:text-slate-900 font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {meta.isPrivate ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                        ) : ch.departmentId ? (
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                        ) : (
                          <Hash className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-orange-400' : 'text-slate-400'}`} />
                        )}
                        <span className="truncate">{ch.name}</span>
                      </span>
                      {ch._count?.messages > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                            active ? 'bg-orange-600 text-white' : 'bg-slate-200/80 text-slate-600'
                          }`}
                        >
                          {ch._count.messages}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. SUB-PROJECT CHAT LOOPS */}
          <div>
            <button
              type="button"
              onClick={() => setOpenGroups((p) => ({ ...p, subProjectLoops: !p.subProjectLoops }))}
              className="w-full flex items-center justify-between px-1.5 mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-1">
                {openGroups.subProjectLoops ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Sub-Project Loops ({categorizedChannels.subProjectLoops.length})
              </span>
            </button>
            {openGroups.subProjectLoops && (
              <div className="space-y-0.5">
                {categorizedChannels.subProjectLoops.length === 0 ? (
                  <p className="px-2.5 py-1 text-[11px] text-slate-400">
                    Every sub-project under {activeProject?.projectCode} automatically gets a loop here.
                  </p>
                ) : (
                  categorizedChannels.subProjectLoops.map((ch) => {
                    const active = ch.id === activeChannel?.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleSelectChannel(ch.id)}
                        className={`w-full text-left rounded-xl px-2.5 py-1.5 transition flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-orange-600 text-white font-bold shadow-2xs'
                            : 'text-slate-700 hover:bg-white hover:text-slate-900 font-semibold'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FolderTree className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-orange-600'}`} />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        {ch._count?.messages > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                              active ? 'bg-orange-800 text-white' : 'bg-orange-100 text-orange-800'
                            }`}
                          >
                            {ch._count.messages}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* 3. ISSUE & TASK CHAT LOOPS (AUTO-CREATED FOR EVERY ISSUE) */}
          <div>
            <button
              type="button"
              onClick={() => setOpenGroups((p) => ({ ...p, issueLoops: !p.issueLoops }))}
              className="w-full flex items-center justify-between px-1.5 mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-1">
                {openGroups.issueLoops ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Issue &amp; Task Loops ({categorizedChannels.issueLoops.length})
              </span>
            </button>
            {openGroups.issueLoops && (
              <div className="space-y-0.5 max-h-56 overflow-y-auto pr-0.5">
                {categorizedChannels.issueLoops.length === 0 ? (
                  <p className="px-2.5 py-1 text-[11px] text-slate-400">
                    Every issue created in this project automatically gets its own chat loop here.
                  </p>
                ) : (
                  categorizedChannels.issueLoops.map((ch) => {
                    const active = ch.id === activeChannel?.id;
                    const meta = parseChannelMeta(ch.description);
                    const wi = workItems.find((w) => w.id === meta.workItemId || w.itemKey === meta.itemKey);
                    const isDone = wi?.status === 'DONE' || wi?.status === 'ACCEPTED';
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleSelectChannel(ch.id)}
                        className={`w-full text-left rounded-xl px-2.5 py-1.5 transition flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-indigo-600 text-white font-bold shadow-2xs'
                            : 'text-slate-700 hover:bg-white hover:text-slate-900 font-semibold'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              isDone
                                ? 'bg-emerald-500'
                                : wi?.status === 'BLOCKED'
                                ? 'bg-rose-500'
                                : wi?.status === 'IN_PROGRESS'
                                ? 'bg-amber-500'
                                : 'bg-indigo-400'
                            }`}
                          />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        {ch._count?.messages > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold shrink-0 ${
                              active ? 'bg-indigo-800 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {ch._count.messages}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* 4. 1-ON-1 DIRECT MESSAGES & INVOLVED PEOPLE */}
          <div>
            <button
              type="button"
              onClick={() => setOpenGroups((p) => ({ ...p, directMessages: !p.directMessages }))}
              className="w-full flex items-center justify-between px-1.5 mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-1">
                {openGroups.directMessages ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Direct Messages &amp; People ({involvedParticipants.length})
              </span>
            </button>
            {openGroups.directMessages && (
              <div className="space-y-0.5">
                {/* Active DM Channels */}
                {categorizedChannels.directMessages.map((dm) => {
                  const active = dm.id === activeChannel?.id;
                  return (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => handleSelectChannel(dm.id)}
                      className={`w-full text-left rounded-xl px-2.5 py-1.5 transition flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-emerald-700 text-white font-bold shadow-2xs'
                          : 'text-slate-700 hover:bg-white font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                        <span className="truncate">{dm.name}</span>
                      </span>
                      {dm._count?.messages > 0 && (
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800">
                          {dm._count.messages}
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* Click any involved person to open a 1-on-1 DM loop */}
                {involvedParticipants.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    disabled={!canOpenDm}
                    onClick={() => canOpenDm && void handleOpenOrCreateDm(person.id)}
                    className={`w-full text-left rounded-xl px-2 py-1.5 transition flex items-center justify-between gap-2 group ${
                      canOpenDm ? 'hover:bg-white' : 'opacity-75 cursor-default'
                    }`}
                    title={canOpenDm ? `Click to open a 1-on-1 Direct Message with ${person.legalName}` : person.legalName}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <AssigneeAvatarChip name={person.legalName} size={20} />
                      <span className="truncate font-semibold text-slate-700 group-hover:text-slate-900">
                        {person.legalName}
                      </span>
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 shrink-0">
                      {person.badge}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* =====================================================================
          CENTER STREAM: CHANNEL HEADER, LIVE ISSUE BAR, HUDDLE, MESSAGES & COMPOSER
         ===================================================================== */}
      <section className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Top Channel Header */}
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {activeChannel?.channelType === 'ISSUE_LOOP' ? (
                <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                  🎯 ISSUE LOOP
                </span>
              ) : activeChannel?.channelType === 'SUBPROJECT_LOOP' ? (
                <span className="rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                  📂 SUB-PROJECT LOOP
                </span>
              ) : activeChannel?.channelType === 'DIRECT_MESSAGE' ? (
                <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                  💬 1-ON-1 DIRECT MESSAGE
                </span>
              ) : (
                <Hash className="h-4 w-4 text-orange-600" />
              )}
              <h3 className="text-sm font-black text-slate-900 truncate">{activeChannel?.name || 'general'}</h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                {involvedParticipants.length} Involved
              </span>
            </div>
            {activeChannelMeta.topic && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">{activeChannelMeta.topic}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search inside current channel */}
            <div className="relative w-44">
              <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={msgSearch}
                onChange={(e) => setMsgSearch(e.target.value)}
                placeholder="Search in loop..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-7 pr-2 py-1 text-[11px] outline-none focus:bg-white focus:border-orange-300"
              />
            </div>

            {/* Channel Canvas Button */}
            <button
              type="button"
              onClick={() => setSlackView(slackView === 'canvas' ? 'stream' : 'canvas')}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                slackView === 'canvas'
                  ? 'border-orange-300 bg-orange-50 text-orange-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-orange-600" /> Canvas
            </button>

            {/* Live Huddle Button */}
            {canToggleHuddle && (
            <button
              type="button"
              onClick={() => void handleToggleHuddle(!activeChannelMeta.huddleActive && !showHuddleEmbed)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-extrabold transition ${
                activeChannelMeta.huddleActive || showHuddleEmbed
                  ? 'bg-emerald-600 text-white shadow-2xs animate-pulse'
                  : 'border border-slate-200 bg-white text-slate-800 hover:border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              {activeChannelMeta.huddleActive || showHuddleEmbed ? 'Huddle Live · End' : 'Start Huddle'}
            </button>
            )}
          </div>
        </div>

        {/* =================================================================
            CONTEXT BANNER WHEN INSIDE AN ISSUE LOOP (#BEMS-XXX) OR SUB-PROJECT LOOP
           ================================================================= */}
        {activeIssueForLoop && (
          <div className="px-5 py-2.5 bg-indigo-50/60 border-b border-indigo-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-black text-indigo-700">{activeIssueForLoop.itemKey}</span>
              <span className="font-bold text-slate-900">{activeIssueForLoop.title}</span>
              <span className="text-[11px] text-slate-500">
                Assignee: <strong>{activeIssueForLoop.assigneeName || 'Unassigned'}</strong> · Reporter:{' '}
                <strong>{activeIssueForLoop.reporterName || 'Staff'}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase text-slate-500">Live Status:</span>
              <select
                disabled={!canMoveIssueStage}
                value={activeIssueForLoop.status}
                onChange={(e) => void handlePatchIssueFromChat(activeIssueForLoop.id, { status: e.target.value })}
                className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-indigo-900 disabled:opacity-60"
              >
                {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <select
                disabled={!canMoveIssueStage}
                value={activeIssueForLoop.priority}
                onChange={(e) => void handlePatchIssueFromChat(activeIssueForLoop.id, { priority: e.target.value })}
                className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 disabled:opacity-60"
              >
                {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((pr) => (
                  <option key={pr} value={pr}>
                    {pr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {activeSubProjectForLoop && (
          <div className="px-5 py-2 bg-orange-50/60 border-b border-orange-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <FolderTree className="h-3.5 w-3.5 text-orange-600" />
              <span className="font-mono font-black text-orange-700">{activeSubProjectForLoop.projectCode}</span>
              <span className="font-bold text-slate-900">{activeSubProjectForLoop.title}</span>
              <span className="rounded bg-white border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                {activeSubProjectForLoop.methodology}
              </span>
            </div>
            <span className="text-[11px] text-slate-600">
              Sub-Project Lead: <strong>{activeSubProjectForLoop.teamLeadName || 'Unassigned'}</strong> ·{' '}
              {activeSubProjectForLoop.membersCount} Members
            </span>
          </div>
        )}

        {/* Live Embedded Audio / Video Huddle Room */}
        {(showHuddleEmbed || activeChannelMeta.huddleActive) && (
          <div className="border-b border-emerald-200 bg-emerald-50/70 px-5 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-black text-emerald-900">
                <Headphones className="h-4 w-4 text-emerald-600" />
                <span>
                  Live Channel Huddle Active in #{activeChannel?.name} ({involvedParticipants.length} invited)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`https://meet.jit.si/${activeChannelMeta.huddleRoom || `bems-huddle-${activeChannel?.id}`}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                >
                  <Video className="h-3 w-3" /> Pop Out Full Screen-Share Room <ExternalLink className="h-3 w-3" />
                </a>
                {canToggleHuddle && (
                <button
                  type="button"
                  onClick={() => void handleToggleHuddle(false)}
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                >
                  Leave / End
                </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Pinned Announcements Strip */}
        {pinnedMessages.length > 0 && slackView === 'stream' && (
          <div className="px-5 py-2 bg-amber-50/70 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-900 overflow-x-auto">
            <Pin className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span className="font-bold shrink-0">Pinned ({pinnedMessages.length}):</span>
            <span className="truncate font-medium">
              {pinnedMessages[0].author?.legalName}: &ldquo;{pinnedMessages[0].body}&rdquo;
            </span>
          </div>
        )}

        {/* =================================================================
            MAIN VIEW SWITCHER: CANVAS vs THREADS vs @MENTIONS vs FILES vs STREAM
           ================================================================= */}
        {slackView === 'canvas' ? (
          <div className="flex-1 p-5 overflow-y-auto space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                  Slack Canvas · Collaborative Channel Runbook &amp; Checklist
                </span>
                <h4 className="text-sm font-black text-slate-900">
                  #{activeChannel?.name} Shared Specification, Runbook &amp; Action Notes
                </h4>
              </div>
              {canEditCanvas && (
              <button
                type="button"
                disabled={savingCanvas}
                onClick={() => void handleSaveCanvas()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Check className="h-3.5 w-3.5" /> {savingCanvas ? 'Saving Canvas...' : 'Save Channel Canvas'}
              </button>
              )}
            </div>
            <textarea
              rows={16}
              readOnly={!canEditCanvas}
              value={canvasDraft}
              onChange={(e) => setCanvasDraft(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 font-mono text-xs text-slate-900 shadow-2xs focus:border-orange-400 outline-none"
            />
          </div>
        ) : slackView === 'threads' ? (
          <div className="flex-1 p-5 overflow-y-auto space-y-3">
            <h4 className="text-sm font-black text-slate-900">All Active Threads Across {activeProject?.title}</h4>
            {allProjectMessages
              .filter((m) => !m.parentMessageId && allProjectMessages.some((r) => r.parentMessageId === m.id))
              .map((root) => {
                const replies = allProjectMessages.filter((r) => r.parentMessageId === root.id);
                return (
                  <div key={root.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-orange-600">#{root.channel?.name || 'channel'}</span>
                      <span className="text-slate-400">{new Date(root.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-xs font-bold text-slate-900">
                      {root.author?.legalName}: <span className="font-normal text-slate-700">{root.body}</span>
                    </div>
                    <div className="pl-4 border-l-2 border-orange-200 space-y-1.5 pt-1">
                      {replies.map((rep) => (
                        <div key={rep.id} className="text-xs text-slate-600">
                          <strong className="text-slate-900">{rep.author?.legalName}:</strong> {rep.body}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        ) : slackView === 'mentions' ? (
          <div className="flex-1 p-5 overflow-y-auto space-y-3">
            <h4 className="text-sm font-black text-slate-900">
              @Mentions &amp; Messages Directed to {actor.legalName}
            </h4>
            {allProjectMessages
              .filter(
                (m) =>
                  String(m.body || '').toLowerCase().includes(actor.legalName.toLowerCase()) ||
                  String(m.body || '').includes('@channel') ||
                  String(m.attachmentsJson || '').includes(actor.id)
              )
              .map((m) => (
                <div
                  key={m.id}
                  onClick={() => m.channel?.id && handleSelectChannel(m.channel.id)}
                  className="cursor-pointer rounded-2xl border border-orange-200 bg-orange-50/40 p-4 space-y-1 hover:border-orange-400"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-orange-700">#{m.channel?.name || 'channel'}</span>
                    <span className="text-slate-400">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-xs font-bold text-slate-900">{m.author?.legalName}</div>
                  <p className="text-xs text-slate-700">{m.body}</p>
                </div>
              ))}
          </div>
        ) : slackView === 'pinned' ? (
          <div className="flex-1 p-5 overflow-y-auto space-y-3">
            <h4 className="text-sm font-black text-slate-900">
              Pinned Decisions, Announcements &amp; Bookmarks
            </h4>
            {allProjectMessages
              .filter((m) => m.isPinned || m.isAnnouncement || bookmarkedIds.includes(m.id))
              .map((m) => (
                <div key={m.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-amber-800">#{m.channel?.name || 'channel'}</span>
                    <span className="text-slate-400">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-xs font-bold text-slate-900">{m.author?.legalName}</div>
                  <p className="text-xs text-slate-800 whitespace-pre-wrap">{m.body}</p>
                </div>
              ))}
          </div>
        ) : slackView === 'files' ? (
          <div className="flex-1 p-5 overflow-y-auto space-y-3">
            <h4 className="text-sm font-black text-slate-900">Shared Files, Voice Notes &amp; Media in Project</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {allProjectMessages
                .flatMap((m) => {
                  try {
                    const arr = m.attachmentsJson ? JSON.parse(m.attachmentsJson) : [];
                    return arr
                      .filter((a: any) => a.fileUrl)
                      .map((a: any) => ({ ...a, authorName: m.author?.legalName, channelName: m.channel?.name }));
                  } catch {
                    return [];
                  }
                })
                .map((att, i) => (
                  <a
                    key={i}
                    href={att.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 hover:border-orange-300"
                  >
                    <div className="text-xs font-bold text-slate-900 truncate">{att.title}</div>
                    <div className="text-[10px] text-slate-500">
                      Shared by {att.authorName} in #{att.channelName}
                    </div>
                  </a>
                ))}
            </div>
          </div>
        ) : (
          /* STANDARD MESSAGE STREAM */
          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            {rootMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 text-slate-400 space-y-3">
                <MessageSquare className="h-8 w-8 text-slate-300" />
                <div>
                  <div className="text-sm font-black text-slate-700">
                    Welcome to #{activeChannel?.name || 'general'}
                  </div>
                  <p className="text-xs max-w-md mt-1 text-slate-500">
                    Send a message to <strong>all {involvedParticipants.length} people involved in {scopeLabel}</strong>, target a <strong>specific person</strong>, record a <strong>🎤 Voice Note</strong>, or run <strong>`/task`</strong>, <strong>`/bug`</strong>, <strong>`/fund`</strong>, <strong>`/poll`</strong>, or <strong>`/standup`</strong>.
                  </p>
                </div>
                {canPostMessage && canRunSlash && (
                <div className="flex flex-wrap justify-center gap-1.5 max-w-lg">
                  {SLASH_COMMANDS.map((sc) => (
                    <button
                      key={sc.cmd}
                      type="button"
                      onClick={() => setDraft(`${sc.sample}`)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-mono font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50"
                    >
                      {sc.cmd}
                    </button>
                  ))}
                </div>
                )}
              </div>
            ) : (
              rootMessages.map((msg) => {
                let reactions: Record<string, string[]> = {};
                try {
                  reactions = msg.reactionsJson ? JSON.parse(msg.reactionsJson) : {};
                } catch {}
                let attachments: any[] = [];
                try {
                  attachments = msg.attachmentsJson ? JSON.parse(msg.attachmentsJson) : [];
                } catch {}
                const replyCount = messages.filter((r) => r.parentMessageId === msg.id).length;
                const linkedIssue = msg.linkedWorkItemId
                  ? workItems.find((w) => w.id === msg.linkedWorkItemId)
                  : null;
                const recipientBadge = attachments.find((a) => a.assetKind === 'RECIPIENT_TARGET_BADGE');
                const pollCards = attachments.filter((a) => a.assetKind === 'ERP_POLL_CARD');
                const financeCards = attachments.filter((a) => a.assetKind === 'ERP_FINANCE_CARD');
                const fileAttachments = attachments.filter((a) => a.fileUrl);

                return (
                  <div
                    key={msg.id}
                    className={`group rounded-2xl border p-3.5 transition ${
                      msg.isAnnouncement
                        ? 'border-orange-300 bg-orange-50/40'
                        : 'border-slate-200/80 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      {msg.isAnnouncement && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                          <Megaphone className="h-3 w-3" /> ANNOUNCEMENT
                        </span>
                      )}
                      {recipientBadge && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            recipientBadge.targetMode === 'SPECIFIC_PEOPLE'
                              ? 'bg-indigo-50 border border-indigo-200 text-indigo-700'
                              : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                          }`}
                        >
                          {recipientBadge.targetMode === 'SPECIFIC_PEOPLE' ? (
                            <>
                              <UserCheck className="h-3 w-3" /> Sent to:{' '}
                              {(recipientBadge.recipients || []).map((r: any) => `@${r.legalName}`).join(', ')}
                            </>
                          ) : (
                            <>
                              <Users className="h-3 w-3" /> {recipientBadge.scopeLabel}
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <AssigneeAvatarChip name={msg.author?.legalName || 'User'} size={28} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-900">{msg.author?.legalName}</span>
                            {msg.author?.jobTitle && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-semibold text-slate-500">
                                {msg.author.jobTitle}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {msg.isPinned && <Pin className="h-3 w-3 text-amber-600" />}
                          </div>
                        </div>
                      </div>

                      {/* Slack Pro Hover Action Bar */}
                      <div className="opacity-0 group-hover:opacity-100 transition flex flex-wrap items-center gap-1">
                        {canPostMessage && QUICK_EMOJIS.slice(0, 5).map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => void handleToggleReaction(msg.id, em)}
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs hover:bg-slate-50"
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setThreadRootId(msg.id)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-orange-300"
                        >
                          Reply
                        </button>
                        {canRunSlash && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleConvertToIssue(msg, 'TASK')}
                              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-orange-300"
                              title="Turn message into tracked BEMS-XXX task"
                            >
                              + Task
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleConvertToIssue(msg, 'BUG')}
                              className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700"
                              title="Turn message into Critical Bug"
                            >
                              + Bug
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setBookmarkedIds((prev) =>
                              prev.includes(msg.id) ? prev.filter((x) => x !== msg.id) : [...prev, msg.id]
                            )
                          }
                          className={`rounded-md border border-slate-200 bg-white p-1 ${
                            bookmarkedIds.includes(msg.id) ? 'text-orange-600' : 'text-slate-400'
                          }`}
                          title="Bookmark message"
                        >
                          <Bookmark className="h-3 w-3" />
                        </button>
                        {canPostMessage && (isExecutive || msg.authorId === actor.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingBody(msg.body);
                            }}
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-900"
                            title="Edit message"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                        )}
                        {canPinMessage && (isExecutive || activeProject?.teamLeadId === actor.id) && (
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(msg.id)}
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:text-amber-600"
                            title="Pin message"
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                        )}
                        {canPostMessage && (isExecutive || msg.authorId === actor.id) && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg.id)}
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-400 hover:text-rose-600"
                            title="Delete message"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Message Body or Inline Edit Input */}
                    {editingMsgId === msg.id ? (
                      <div className="mt-2 pl-9 flex items-center gap-2">
                        <input
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                          className="flex-1 rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEditMessage(msg.id)}
                          className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed pl-9">
                        {msg.body}
                      </p>
                    )}

                    {/* INTERACTIVE ERP WORK ITEM CARD INSIDE CHAT (1-CLICK STATUS CHANGE & JUMP TO ISSUE LOOP) */}
                    {linkedIssue && (
                      <div className="mt-2.5 ml-9 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-black text-indigo-700">{linkedIssue.itemKey}</span>
                          <span className="font-bold text-slate-900 truncate">{linkedIssue.title}</span>
                          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                            {linkedIssue.priority}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            disabled={!canMoveIssueStage}
                            value={linkedIssue.status}
                            onChange={(e) => void handlePatchIssueFromChat(linkedIssue.id, { status: e.target.value })}
                            className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-extrabold text-indigo-900 disabled:opacity-60"
                          >
                            {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'QA_TESTING', 'BLOCKED', 'DONE'].map(
                              (st) => (
                                <option key={st} value={st}>
                                  {st.replace(/_/g, ' ')}
                                </option>
                              )
                            )}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const loopChan = channels.find(
                                (c) => c.slug === `issue-${linkedIssue.itemKey.toLowerCase()}`
                              );
                              if (loopChan) handleSelectChannel(loopChan.id);
                            }}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-700"
                          >
                            Open #{linkedIssue.itemKey} Loop →
                          </button>
                        </div>
                      </div>
                    )}

                    {/* INTERACTIVE ERP FINANCE REQUISITION CARD */}
                    {financeCards.map((fc, idx) => (
                      <div
                        key={idx}
                        className="mt-2.5 ml-9 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <DollarSign className="h-4 w-4 text-emerald-700" />
                          <div>
                            <div className="font-black text-slate-900">
                              {fc.requestNumber} · ₦{Number(fc.amountNgn || 0).toLocaleString()}
                            </div>
                            <div className="text-[11px] text-slate-600">{fc.purpose}</div>
                          </div>
                        </div>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                          {fc.status || 'PENDING_GMD'}
                        </span>
                      </div>
                    ))}

                    {/* INTERACTIVE LIVE TEAM POLL CARD */}
                    {pollCards.map((poll, idx) => {
                      const totalVotes = (poll.options || []).reduce(
                        (acc: number, o: any) => acc + (Array.isArray(o.voterIds) ? o.voterIds.length : 0),
                        0
                      );
                      return (
                        <div
                          key={idx}
                          className="mt-2.5 ml-9 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-black text-slate-900 flex items-center gap-1.5">
                              <BarChart2 className="h-3.5 w-3.5 text-orange-600" /> {poll.question}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500">{totalVotes} vote(s)</span>
                          </div>
                          <div className="space-y-1.5">
                            {(poll.options || []).map((opt: any) => {
                              const count = Array.isArray(opt.voterIds) ? opt.voterIds.length : 0;
                              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                              const voted = Array.isArray(opt.voterIds) && opt.voterIds.includes(actor.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={!canRunSlash}
                                  onClick={() => canRunSlash && void handleVotePoll(msg.id, opt.id)}
                                  className={`w-full text-left rounded-lg border p-2 transition relative overflow-hidden ${
                                    voted
                                      ? 'border-orange-400 bg-orange-50/70 font-bold'
                                      : 'border-slate-200 bg-white hover:border-slate-300'
                                  } disabled:opacity-75`}
                                >
                                  <div className="flex items-center justify-between relative z-10">
                                    <span>
                                      {voted ? '✓ ' : ''}
                                      {opt.label}
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-600">
                                      {count} ({pct}%)
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* FILE, IMAGE & VOICE NOTE ATTACHMENTS */}
                    {fileAttachments.length > 0 && (
                      <div className="mt-2.5 ml-9 flex flex-wrap gap-2">
                        {fileAttachments.map((att, idx) =>
                          att.assetKind === 'AUDIO_VOICE_NOTE' || String(att.fileUrl).endsWith('.webm') ? (
                            <div
                              key={idx}
                              className="rounded-xl border border-orange-200 bg-orange-50/60 px-3 py-2 flex items-center gap-2"
                            >
                              <Mic className="h-4 w-4 text-orange-600 shrink-0" />
                              <span className="text-[11px] font-bold text-slate-800">{att.title}</span>
                              <audio controls src={att.fileUrl} className="h-7 w-48" />
                            </div>
                          ) : att.assetKind === 'IMAGE' ? (
                            <a key={idx} href={att.fileUrl} target="_blank" rel="noreferrer">
                              <img
                                src={att.fileUrl}
                                alt={att.title}
                                className="h-28 w-40 rounded-xl border border-slate-200 object-cover"
                              />
                            </a>
                          ) : (
                            <a
                              key={idx}
                              href={att.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-orange-300"
                            >
                              <FileText className="h-3.5 w-3.5 text-orange-600" />
                              {att.title}
                            </a>
                          )
                        )}
                      </div>
                    )}

                    {/* Reactions + Thread Reply Counter */}
                    <div className="mt-2.5 ml-9 flex flex-wrap items-center gap-2">
                      {Object.entries(reactions).map(([em, users]) =>
                        users.length > 0 ? (
                          <button
                            key={em}
                            type="button"
                            disabled={!canPostMessage}
                            onClick={() => canPostMessage && void handleToggleReaction(msg.id, em)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              users.includes(actor.id)
                                ? 'border-orange-300 bg-orange-50 text-orange-800'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            } disabled:opacity-75`}
                          >
                            {em} {users.length}
                          </button>
                        ) : null
                      )}
                      {replyCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setThreadRootId(msg.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline"
                        >
                          <MessageSquare className="h-3 w-3" /> {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>
        )}

        {/* =================================================================
            BEMS SLACK PRO COMPOSER WITH RECIPIENT TARGETING & /SLASH COMMANDS
           ================================================================= */}
        {slackView === 'stream' && canPostMessage && (
          <form
            onSubmit={(e) => void handleSendMessage(e)}
            className="border-t border-slate-200 p-3.5 bg-[#f8fafc] space-y-2.5 relative"
          >
            {/* Slash Command Palette Popup */}
            {showSlashMenu && (
              <div className="absolute bottom-full left-3.5 mb-2 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xl z-40 space-y-1 text-xs">
                <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100">
                  <span className="text-[10px] font-extrabold uppercase text-orange-600">
                    ⚡ BEMS ERP Slash Commands
                  </span>
                  <button type="button" onClick={() => setShowSlashMenu(false)} className="text-slate-400">
                    ✕
                  </button>
                </div>
                {SLASH_COMMANDS.map((sc) => (
                  <button
                    key={sc.cmd}
                    type="button"
                    onClick={() => {
                      if (sc.cmd === '/poll') {
                        setShowSlashMenu(false);
                        setShowPollModal(true);
                      } else {
                        setDraft(sc.sample);
                        setShowSlashMenu(false);
                      }
                    }}
                    className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-orange-50 transition flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-mono font-black text-slate-900">
                        {sc.cmd} <span className="font-sans font-bold text-orange-600">· {sc.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{sc.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* @Mention Picker Popup */}
            {showMentionMenu && (
              <div className="absolute bottom-full left-32 mb-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl z-40 max-h-56 overflow-y-auto text-xs space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraft((p) => `${p}@channel `);
                    setShowMentionMenu(false);
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-1.5 font-bold text-orange-700 hover:bg-orange-50"
                >
                  @channel (Notify Everyone in Loop)
                </button>
                {involvedParticipants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => `${prev}@${p.legalName} `);
                      setShowMentionMenu(false);
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span>@{p.legalName}</span>
                    <span className="text-[10px] text-slate-400">{p.badge}</span>
                  </button>
                ))}
              </div>
            )}

            {/* RECIPIENT TARGETING BAR: SEND TO ALL INVOLVED vs SEND TO SPECIFIC PERSON(S) */}
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Send To:
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetMode('ALL_INVOLVED')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      targetMode === 'ALL_INVOLVED'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <Users className="h-3 w-3" /> All Involved in {scopeLabel} ({involvedParticipants.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetMode('SPECIFIC_PEOPLE')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      targetMode === 'SPECIFIC_PEOPLE'
                        ? 'bg-orange-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <UserCheck className="h-3 w-3" /> Specific Person(s) ({selectedRecipientIds.length})
                  </button>
                </div>

                {targetMode === 'SPECIFIC_PEOPLE' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoSendDm}
                      onChange={(e) => setAlsoSendDm(e.target.checked)}
                      className="rounded border-slate-300 text-orange-600"
                    />
                    Also drop into their 1-on-1 Direct Message
                  </label>
                )}
              </div>

              {targetMode === 'SPECIFIC_PEOPLE' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                  {involvedParticipants.map((p) => {
                    const selected = selectedRecipientIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setSelectedRecipientIds((prev) =>
                            prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                          selected
                            ? 'border-orange-500 bg-orange-50 text-orange-800'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {p.legalName} <span className="text-[9px] opacity-75">({p.badge})</span>
                      </button>
                    );
                  })}
                  <select
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && !selectedRecipientIds.includes(val)) {
                        setSelectedRecipientIds((prev) => [...prev, val]);
                      }
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    <option value="">+ Add any other staff...</option>
                    {allStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.legalName} ({s.jobTitle || s.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pendingAttachments.map((att, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-orange-800"
                  >
                    {att.title}
                    <button
                      type="button"
                      onClick={() => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-orange-600 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => {
                  const v = e.target.value;
                  setDraft(v);
                  if (v === '/') setShowSlashMenu(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder={`Message #${activeChannel?.name || 'general'} or type /task, /bug, /fund, /poll, /standup...`}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-orange-400 focus:outline-none resize-none"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 shadow-2xs"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </div>

            {/* Bottom Rich Formatting & ERP Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {canRunSlash && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowSlashMenu((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800"
                    >
                      <Zap className="h-3 w-3 text-orange-400" /> /Slash Commands
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPollModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:border-orange-300"
                    >
                      <BarChart2 className="h-3 w-3 text-orange-600" /> Poll
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowMentionMenu((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700 hover:border-orange-300"
                >
                  <AtSign className="h-3 w-3 text-indigo-600" /> Mention
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleVoiceRecording()}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold transition ${
                    isRecordingAudio
                      ? 'border-rose-300 bg-rose-600 text-white animate-pulse'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300'
                  }`}
                >
                  {isRecordingAudio ? (
                    <>
                      <Square className="h-3 w-3" /> Stop ({recordingSeconds}s)
                    </>
                  ) : (
                    <>
                      <Mic className="h-3 w-3 text-orange-600" /> Voice Note
                    </>
                  )}
                </button>
                <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-orange-300">
                  <Paperclip className="h-3 w-3 text-orange-600" /> File / Photo
                  <input type="file" className="hidden" onChange={handleUploadChatFile} />
                </label>
                <select
                  value={linkedWorkItemId}
                  onChange={(e) => setLinkedWorkItemId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 max-w-[180px]"
                >
                  <option value="">Link #Issue...</option>
                  {workItems.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.itemKey} · {w.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => insertFormat('**')}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                  title="Bold"
                >
                  <Bold className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('_')}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                  title="Italic"
                >
                  <Italic className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('`')}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                  title="Code"
                >
                  <Code className="h-3 w-3" />
                </button>
              </div>

              {canPinMessage && (isExecutive || activeProject?.teamLeadId === actor.id) && (
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAnnouncement}
                    onChange={(e) => setIsAnnouncement(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600"
                  />
                  Post as Announcement
                </label>
              )}
            </div>
          </form>
        )}
      </section>

      {/* =====================================================================
          RIGHT PANE: THREADED REPLIES DRAWER
         ===================================================================== */}
      {threadRoot && (
        <aside className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 bg-[#f8fafc] flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">Thread · #{activeChannel?.name}</span>
            <button
              type="button"
              onClick={() => setThreadRootId(null)}
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <div className="text-xs font-extrabold text-slate-900">{threadRoot.author?.legalName}</div>
              <p className="text-xs text-slate-700 whitespace-pre-wrap">{threadRoot.body}</p>
            </div>
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Replies ({threadReplies.length})
            </div>
            {threadReplies.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-900">{r.author?.legalName}</span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-slate-700 whitespace-pre-wrap">{r.body}</p>
              </div>
            ))}
          </div>
          {canPostMessage && (
          <form
            onSubmit={(e) => void handleSendMessage(e, threadRoot.id)}
            className="p-3 border-t border-slate-200 bg-white flex gap-2"
          >
            <input
              value={threadDraft}
              onChange={(e) => setThreadDraft(e.target.value)}
              placeholder="Reply in thread..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-orange-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Reply
            </button>
          </form>
          )}
        </aside>
      )}

      {/* =====================================================================
          MODAL 1: CREATE LIVE TEAM POLL
         ===================================================================== */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleLaunchPoll}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">Launch Live Team Poll in #{activeChannel?.name}</h3>
              <button type="button" onClick={() => setShowPollModal(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Poll Question</label>
              <input
                required
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="e.g. Ready to promote v1.4 to Production?"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Voting Options (One per line)
              </label>
              <textarea
                rows={4}
                value={pollOptionsText}
                onChange={(e) => setPollOptionsText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="rounded-xl border border-slate-200 px-3.5 py-1.5 font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="rounded-xl bg-orange-600 px-4 py-1.5 font-bold text-white hover:bg-orange-700"
              >
                Post Live Poll
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: CREATE NEW PUBLIC OR PRIVATE CHANNEL
         ===================================================================== */}
      {showNewChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleCreateChannel}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Create Slack Channel / Loop</h3>
              <button type="button" onClick={() => setShowNewChannel(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <input
              required
              value={newChanName}
              onChange={(e) => setNewChanName(e.target.value)}
              placeholder="Channel Name (e.g. lagos-field-ops, architecture-review)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-900"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newChanType}
                onChange={(e) => setNewChanType(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold text-slate-800"
              >
                <option value="DEPARTMENT">Department Channel</option>
                <option value="SQUAD">Squad / Sub-Team</option>
                <option value="BLOCKERS">Blockers &amp; Escalations</option>
                <option value="HANDOVER">Handover &amp; QA</option>
              </select>
              <select
                value={newChanDeptId}
                onChange={(e) => setNewChanDeptId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold text-slate-800"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              value={newChanDesc}
              onChange={(e) => setNewChanDesc(e.target.value)}
              placeholder="Channel purpose / topic (optional)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newChanPrivate}
                onChange={(e) => setNewChanPrivate(e.target.checked)}
                className="rounded border-slate-300 text-orange-600"
              />
              🔒 Make Private Channel (Invite-only visibility)
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewChannel(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-4 py-1.5 font-bold text-white hover:bg-orange-700"
              >
                Create Channel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
