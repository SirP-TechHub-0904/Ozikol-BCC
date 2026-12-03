import 'dart:async';
import 'dart:io';
import 'package:flutter/foundation.dart';
import '../../workstations/presentation/workstation_view.dart';
import '../../workstations/services/workstation_watcher_service.dart';
import '../../workstations/state/workstation_shift_state.dart';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/services/connectivity_service.dart';
import '../../../core/services/client_config_service.dart';
import '../../../core/services/realtime_sync_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/services/in_app_update_service.dart';
import '../../../core/widgets/app_badge.dart';
import '../../../core/widgets/app_drawer.dart';
import '../../../core/widgets/app_top_bar.dart';
import '../../../core/widgets/exit_confirmation_dialog.dart';
import '../../../core/widgets/offline_status_bar.dart';
import '../../../core/widgets/tenant_avatar.dart';
import '../../../core/widgets/tenant_cached_image.dart';
import '../../../core/widgets/update_banner.dart';
import '../../../core/config/single_tenant_config.dart';
import '../../../core/models/workspace.dart';
import '../../../core/theme/theme_provider.dart';
import '../../workspace_auth/presentation/workspace_login_screen.dart';
import '../../workspace_auth/presentation/workspace_switcher_dock.dart';
import '../../workspace_auth/presentation/widgets/workspace_switch_dialog.dart';
import '../../workspace_auth/state/workspace_state.dart';
import '../../notifications/data/notification_service.dart';
import '../../notifications/presentation/notifications_sheet.dart';
import '../../../core/localization/language_provider.dart';
import '../../../core/widgets/oz_lang_switcher.dart';
import '../data/dashboard_repository.dart';
import '../models/dashboard_metrics.dart';
import 'widgets/user_profile_end_drawer.dart';
import 'screens/user_directory/user_dashboard_overview_view.dart';
import 'screens/user_directory/all_members_view.dart';
import 'screens/user_directory/user_categories_view.dart';
import 'screens/user_directory/registration_form_builder_view.dart';
import 'screens/user_directory/auth_page_setup_view.dart';
import 'screens/user_directory/kpis_leaderboard_view.dart';
import 'screens/user_directory/user_settings_view.dart';
import 'screens/user_directory/user_create_view.dart';
import 'screens/user_directory/user_details_view.dart';
import 'screens/user_directory/user_edit_view.dart';
import 'screens/identity_access/identity_dashboard_view.dart';
import 'screens/identity_access/roles_permissions_view.dart';
import 'screens/identity_access/member_invitations_view.dart';
import 'screens/identity_access/member_invitation_create_view.dart';
import 'screens/identity_access/global_security_policies_view.dart';
import 'screens/manage_account/my_account_profile_view.dart';
import 'screens/manage_account/change_password_view.dart';
import 'screens/manage_account/two_factor_security_view.dart';
import 'screens/manage_account/manage_devices_view.dart';
import 'screens/manage_account/login_activity_view.dart';
import 'screens/manage_account/account_roles_privileges_view.dart';
import 'screens/billing/subscription_plans_view.dart';
import 'screens/billing/subscriptions_invoices_view.dart';
import 'screens/identity_access/security_audit_logs_view.dart';
import 'screens/identity_access/error_codes_view.dart';
import 'screens/member_workspace/workspace_home_view.dart';
import '../../committees/presentation/admin/committees_admin_dashboard_view.dart';
import '../../committees/presentation/admin/committees_manage_view.dart';
import '../../committees/presentation/admin/committees_registrations_view.dart';
import '../../committees/presentation/admin/committees_reports_admin_view.dart';
import '../../committees/presentation/admin/committees_forms_view.dart';
import '../../committees/presentation/admin/committees_settings_view.dart';
import '../../committees/presentation/member/committees_member_hub_view.dart';
import '../../committees/presentation/member/committees_discover_view.dart';
import '../../committees/presentation/member/committees_detail_view.dart';
import '../../committees/presentation/member/committees_report_composer_view.dart';
import '../../committees/presentation/member/committees_cloud_vault_view.dart';
import '../../committees/state/committees_state.dart';
import '../../workforce/presentation/workforce_roster_screen.dart';
import '../../workforce/presentation/workforce_clock_screen.dart';
import '../../workforce/presentation/workforce_admin_monitor_screen.dart';

/// Clean adaptive dashboard shell delivering 1-to-1 operational and visual parity
/// with the Ozikol BCC Angular Web Console Dashboard (`/dashboard/console`).
/// Accommodates desktop window layouts (multi-column) and mobile viewports.
class DashboardShellScreen extends ConsumerStatefulWidget {
  /// Creates the primary [DashboardShellScreen].
  const DashboardShellScreen({super.key});

  @override
  ConsumerState<DashboardShellScreen> createState() => _DashboardShellScreenState();
}

class _DashboardShellScreenState extends ConsumerState<DashboardShellScreen>
    with SingleTickerProviderStateMixin {
  StreamSubscription<ViolationEvent>? _violationSub;
  ViolationEvent? _activeViolation;
  Timer? _violationDismissTimer;
  final TextEditingController _kioskUnlockPinCtrl = TextEditingController();
  bool _isKioskUnlocking = false;
  bool _obscureKioskPassword = true;
  String? _kioskUnlockError;
  final GlobalKey<ScaffoldState> _mobileScaffoldKey = GlobalKey<ScaffoldState>();
  int _selectedNavIndex = 0;
  final List<int> _navHistory = [0];
  String? _activeStatusFilter;
  String? _activeCategoryFilter;
  bool _isSidebarCollapsed = false;
  late AnimationController _refreshAnimController;
  Map<String, dynamic>? _selectedMember;
  String? _selectedCommitteeId;

  /// <summary>
  /// Navigates to the full-page 360-degree Member Command Center view for a member.
  /// </summary>
  void _navigateToMemberDetails(Map<String, dynamic> member) {
    setState(() {
      _selectedMember = member;
    });
    _navigateToTab(17);
  }

  /// <summary>
  /// Navigates to the full-page Member Edit view for a member.
  /// </summary>
  void _navigateToMemberEdit(Map<String, dynamic> member) {
    setState(() {
      _selectedMember = member;
    });
    _navigateToTab(18);
  }

  /// <summary>
  /// Navigates to a specific screen index with optional filtering and history tracking.
  /// </summary>
  /// <param name="index">Target tab index.</param>
  /// <param name="filterStatus">Optional member status filter to pre-select.</param>
  /// <param name="categoryFilter">Optional category filter (ID or name) to pre-select.</param>
  /// <param name="clearHistory">If true, resets navigation history stack.</param>
  void _navigateToTab(int index, {String? filterStatus, String? categoryFilter, bool clearHistory = false}) {
    if (_selectedNavIndex == index &&
        _activeStatusFilter == filterStatus &&
        _activeCategoryFilter == categoryFilter) {
      return;
    }
    setState(() {
      if (clearHistory) {
        _navHistory.clear();
        if (index != 0) {
          _navHistory.add(0);
        }
        _navHistory.add(index);
      } else {
        if (_navHistory.isEmpty) {
          _navHistory.add(0);
        }
        if (_navHistory.last != _selectedNavIndex) {
          _navHistory.add(_selectedNavIndex);
        }
        _navHistory.add(index);
      }
      _selectedNavIndex = index;
      _activeStatusFilter = filterStatus;
      _activeCategoryFilter = categoryFilter;
    });
  }

  /// <summary>
  /// Pops the navigation history stack and returns to the previous screen.
  /// </summary>
  void _navigateBack() {
    setState(() {
      if (_navHistory.length > 1) {
        _navHistory.removeLast();
        _selectedNavIndex = _navHistory.last;
      } else {
        _selectedNavIndex = 0;
        _navHistory.clear();
        _navHistory.add(0);
      }
      _activeStatusFilter = null;
      _activeCategoryFilter = null;
    });
  }

  /// Toggles the desktop sidebar between expanded (250px) and collapsed (68px) rail mode.
  void _toggleSidebarCollapse() {
    setState(() {
      _isSidebarCollapsed = !_isSidebarCollapsed;
    });
  }

  /// <summary>
  /// Switches between Account &amp; Security suite tabs when operating in Administration Console mode.
  /// Synchronizes horizontal tab navigation with the desktop sidebar menu selection.
  /// </summary>
  /// <param name="tabKey">The selected account sub-tab key ('password', '2fa', 'devices', 'activity', 'roles').</param>
  void _handleAccountTabAdmin(String tabKey) {
    switch (tabKey) {
      case 'password':
        _navigateToTab(12);
        break;
      case '2fa':
        _navigateToTab(13);
        break;
      case 'devices':
        _navigateToTab(14);
        break;
      case 'activity':
        _navigateToTab(15);
        break;
      case 'roles':
      default:
        _navigateToTab(20);
        break;
    }
  }

  /// <summary>
  /// Switches between Account &amp; Security suite tabs when operating in Personal Member Workspace mode.
  /// Synchronizes horizontal tab navigation with the desktop sidebar menu selection.
  /// </summary>
  /// <param name="tabKey">The selected account sub-tab key ('password', '2fa', 'devices', 'activity', 'roles').</param>
  void _handleAccountTabMember(String tabKey) {
    switch (tabKey) {
      case 'password':
        _navigateToTab(2);
        break;
      case '2fa':
        _navigateToTab(3);
        break;
      case 'devices':
        _navigateToTab(4);
        break;
      case 'activity':
        _navigateToTab(5);
        break;
      case 'roles':
      default:
        _navigateToTab(6);
        break;
    }
  }

  /// <summary>
  /// Navigates to an in-app destination triggered by a notification action URL.
  /// Seamlessly parses path and query parameters (e.g., '?tab=devices', '?tab=password').
  /// </summary>
  /// <param name="actionUrl">Relative or absolute action destination path.</param>
  void _handleNotificationAction(String actionUrl) {
    try {
      final uri = Uri.parse(actionUrl);
      final path = uri.path.toLowerCase();
      final tab = uri.queryParameters['tab']?.toLowerCase();

      final activeWs = ref.read(workspaceStateProvider).activeWorkspace;
      final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
      final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

      if (path.contains('account') || path.contains('security') || path.contains('identity')) {
        if (isAdministration) {
          _handleAccountTabAdmin(tab ?? 'devices');
        } else {
          _handleAccountTabMember(tab ?? 'devices');
        }
      } else if (path.contains('member') || path.contains('user')) {
        _navigateToTab(isAdministration ? 1 : 0);
      } else {
        _navigateToTab(0);
      }
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    _refreshAnimController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(realtimeSyncServiceProvider).connect();

      // Initialize Workstation Gatekeeper background monitor on Windows Desktop
      // Strictly enforced: ONLY activates if licensed/active on the administrator end
      if (!kIsWeb && Platform.isWindows) {
        final activeWs = ref.read(workspaceStateProvider).activeWorkspace;
        final watcher = ref.read(workstationWatcherProvider);
        if (activeWs != null && activeWs.isFeatureActive('bcp-workspace')) {
          watcher.initializeAndStart(
            userId: (activeWs.userId != null && activeWs.userId!.trim().isNotEmpty)
                ? activeWs.userId
                : (activeWs.userEmail ?? activeWs.tenantKey),
            userName: (activeWs.userFullName != null && activeWs.userFullName!.trim().isNotEmpty)
                ? activeWs.userFullName
                : (activeWs.userEmail ?? activeWs.organizationName),
            userEmail: activeWs.userEmail ?? activeWs.tenantKey,
            organizationName: activeWs.organizationName,
          );
        }
        _violationSub = watcher.onViolationIntercepted.listen((event) {
          if (mounted) {
            setState(() {
              _activeViolation = event;
            });
            _violationDismissTimer?.cancel();
            _violationDismissTimer = Timer(const Duration(seconds: 10), () {
              if (mounted) {
                setState(() => _activeViolation = null);
              }
            });
          }
        });
      }
    });
  }

  @override
  void dispose() {
    _refreshAnimController.dispose();
    _violationSub?.cancel();
    _violationDismissTimer?.cancel();
    _kioskUnlockPinCtrl.dispose();
    super.dispose();
  }

  bool _isRefreshing = false;
  int _activeCanvasRefreshTick = 0;
  Offset? _aiFloatingOffset;

  /// Remakes all requests across the workspace:
  /// 1. Tenant organization branding (logo, icon, organization name) via /api/SettingsApi/brand
  /// 2. Dashboard operational metrics, member counters, and telemetry audit trail via /api/DashboardApi/metrics
  /// 3. Unread notification counters and feed via /api/Notifications/feed
  /// 4. Invalidate and re-fetch currently active screen canvas
  Future<void> _triggerRefresh() async {
    if (_isRefreshing) return;
    setState(() => _isRefreshing = true);
    _refreshAnimController.repeat();

    try {
      // Evict in-memory and disk image caches so updated brand assets re-render immediately
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();

      // 1. Refresh tenant organization branding and custom assets
      await ref.read(workspaceStateProvider.notifier).refreshWorkspaceBranding();

      // 2. Refetch dashboard metrics and audit trail
      await ref.read(dashboardMetricsProvider.notifier).refresh();

      // 3. Refetch notifications feed and unread count
      await ref.read(notificationProvider.notifier).loadFeed();

      // 4. Force reload signal on active canvas view
      _activeCanvasRefreshTick++;

      // Brief animation dwell so spin feels responsive and organic
      await Future.delayed(const Duration(milliseconds: 600));

      if (mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                const Icon(Icons.check_circle_rounded, color: Colors.white, size: 16),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'dashboard.workspace_refreshed'.tr(ref, fallback: 'Workspace refreshed.'),
                    style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w500),
                  ),
                ),
              ],
            ),
            duration: const Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          ),
        );
      }
    } catch (_) {
      // Gracefully handle network errors
    } finally {
      if (mounted) {
        _refreshAnimController.reset();
        setState(() => _isRefreshing = false);
      }
    }
  }

  /// Strictly true ONLY when the workspace is licensed for BCP Workspace AND the user has started active work duty.
  bool get isWorkModeActive {
    final activeWs = ref.read(workspaceStateProvider).activeWorkspace;
    final shiftState = ref.read(workstationShiftProvider);
    final isWorkspaceLicensed = activeWs != null && activeWs.isFeatureActive('bcp-workspace');
    return isWorkspaceLicensed && shiftState.isStrictlyAtWork;
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(workspaceStateProvider);
    final notifState = ref.watch(notificationProvider);
    final updateAsync = ref.watch(appUpdateCheckProvider);
    final metricsAsync = ref.watch(dashboardMetricsProvider);
    final connStatus = ref.watch(connectivityStatusProvider);
    final isOnline = connStatus == ConnectivityStatus.online;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final activeWs = state.activeWorkspace;
    final watcher = ref.watch(workstationWatcherProvider);
    final shiftState = ref.watch(workstationShiftProvider);
    final isWorkspaceLicensed = activeWs != null && activeWs.isFeatureActive('bcp-workspace');
    final workModeActive = isWorkspaceLicensed && shiftState.isStrictlyAtWork;

    // Strict Work-Mode Gate: ONLY monitor, log activity, or run inactivity timers when Work Mode is actively running
    if (!kIsWeb && Platform.isWindows) {
      if (workModeActive && !watcher.isMonitoring) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          watcher.startGuarding();
        });
      } else if (!workModeActive && watcher.isMonitoring) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          watcher.stopGuarding();
        });
      }
    }
    final metrics = metricsAsync.value ?? DashboardMetrics.empty();
    final isTelemetryLoading = metricsAsync.isLoading;

    ref.listen<AsyncValue<DashboardMetrics>>(dashboardMetricsProvider, (prev, next) {
      if (next.isLoading && !_refreshAnimController.isAnimating) {
        _refreshAnimController.repeat();
      } else if (!next.isLoading && _refreshAnimController.isAnimating && !_isRefreshing) {
        _refreshAnimController.reset();
      }
    });

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        // If the mobile navigation drawer is currently open, close it instead of prompting to exit the app
        if (_mobileScaffoldKey.currentState?.isDrawerOpen ?? false) {
          _mobileScaffoldKey.currentState?.closeDrawer();
          return;
        }
        if (_mobileScaffoldKey.currentState?.isEndDrawerOpen ?? false) {
          _mobileScaffoldKey.currentState?.closeEndDrawer();
          return;
        }
        final shouldQuit = await ExitConfirmationDialog.show(context);
        if (shouldQuit) {
          SystemNavigator.pop();
        }
      },
      child: LayoutBuilder(
        builder: (context, constraints) {
          final isDesktop = constraints.maxWidth >= 900;

          if (isDesktop) {
            return _buildDesktopLayout(
              context,
              isDark: isDark,
              activeWs: activeWs,
              notifCount: notifState.unreadCount,
              updateAsync: updateAsync,
              metrics: metrics,
              isLoading: isTelemetryLoading,
              isOnline: isOnline,
              watcher: watcher,
            );
          }

          return _buildMobileLayout(
            context,
            isDark: isDark,
            activeWs: activeWs,
            notifCount: notifState.unreadCount,
            updateAsync: updateAsync,
            metrics: metrics,
            isLoading: isTelemetryLoading,
            isOnline: isOnline,
            watcher: watcher,
          );
        },
      ),
    );
  }

  // =========================================================================
  // DESKTOP LAYOUT (>= 900px)
  // =========================================================================

  Widget _buildDesktopLayout(
    BuildContext context, {
    required bool isDark,
    required Workspace? activeWs,
    required int notifCount,
    required AsyncValue<dynamic> updateAsync,
    required DashboardMetrics metrics,
    required bool isLoading,
    required bool isOnline,
    required WorkstationWatcherService watcher,
  }) {
    return Scaffold(
      backgroundColor: isDark ? AppColors.backgroundDark : const Color(0xFFF8FAFC),
      body: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (_) => watcher.recordUserActivity(isExplicitAction: true),
        onPointerMove: (_) => watcher.recordUserActivity(),
        onPointerHover: (_) => watcher.recordUserActivity(),
        child: Focus(
          autofocus: true,
          onKeyEvent: (node, event) {
            watcher.recordUserActivity(isExplicitAction: true);
            return KeyEventResult.ignored;
          },
          child: Stack(
        children: [
          Row(
            children: [
              // 1. Far Left Multi-Tenant Workspace Switcher Dock (68px)
              if (!SingleTenantConfig.isLocked) const WorkspaceSwitcherDock(),

              // 2. Persistent Navigation Sidebar (250px expanded / 68px collapsed) - Matches Angular BCC Admin
              AppDrawer(
                isPermanentSidebar: true,
                isCollapsed: _isSidebarCollapsed,
                width: 250,
                collapsedWidth: 68,
                onToggleCollapse: _toggleSidebarCollapse,
                header: _buildDesktopSidebarHeader(
                  isDark,
                  activeWs,
                  isCollapsed: _isSidebarCollapsed,
                ),
                sections: _buildNavigationSections(isDark, activeWs),
                footer: _buildDesktopSidebarFooter(
                  isDark,
                  activeWs,
                  isCollapsed: _isSidebarCollapsed,
                ),
              ),

              // 3. Main Workspace Canvas
              Expanded(
                child: Column(
                  children: [
                    // Top Application Bar matching Angular Web Header
                    _buildDesktopTopBar(
                      context,
                      isDark,
                      activeWs,
                      notifCount,
                      isOnline: isOnline,
                    ),

                    // In-App Update Banner
                    updateAsync.maybeWhen(
                      data: (res) => res.hasUpdate && res.updateInfo != null
                          ? UpdateBanner(updateInfo: res.updateInfo!)
                          : const SizedBox.shrink(),
                      orElse: () => const SizedBox.shrink(),
                    ),

                    // Offline Network Resilience Bar
                    const OfflineStatusBar(),

                    // Central Feature Expiration Notice (Strictly visible to BCC Admins in Admin mode)
                    _buildFeatureExpirationBanner(isDark, activeWs),

                    // Main Active View Canvas
                    Expanded(
                      child: _buildActiveViewCanvas(
                        isDark: isDark,
                        isOnline: isOnline,
                        isLoading: isLoading,
                        metrics: metrics,
                        activeWs: activeWs,
                        isMobile: false,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),

          // Adjustable Floating Ozi AI Assistant Icon Button
          Positioned(
            left: _aiFloatingOffset?.dx,
            top: _aiFloatingOffset?.dy,
            right: _aiFloatingOffset == null ? 24 : null,
            bottom: _aiFloatingOffset == null ? 24 : null,
            child: _buildOziAiFloatingButton(isDark, isMobile: false),
          ),

          // Slide-down Workplace Policy Restriction Intercept Notification Banner (only if Work Mode is active)
          if (isWorkModeActive && _activeViolation != null)
            Positioned(
              top: 72,
              right: 24,
              child: _buildViolationSlideBanner(isDark, _activeViolation!, watcher),
            ),

          // Workstation Inactivity Countdown Warning Overlay (only when Work Mode is active)
          if (isWorkModeActive && watcher.isIdleCountdownActive && !watcher.isLocked)
            Positioned.fill(
              child: _buildInactivityCountdownOverlay(isDark, watcher),
            ),

          // Workstation Force-Lock Full-Screen Kiosk Overlay (only if active)
          if (watcher.isLocked && (activeWs?.isFeatureActive('bcp-workspace') ?? false))
            Positioned.fill(
              child: _buildWorkstationKioskLockOverlay(isDark, watcher, activeWs),
            ),

          // Full Workspace Refresh Loading Overlay
          if (_isRefreshing)
            Positioned.fill(
              child: _buildRefreshingOverlay(isDark),
            ),
        ],
      ),
    ),
  ),
);
  }

  // =========================================================================
  // MOBILE LAYOUT (< 900px)
  // =========================================================================

  Widget _buildMobileLayout(
    BuildContext context, {
    required bool isDark,
    required Workspace? activeWs,
    required int notifCount,
    required AsyncValue<dynamic> updateAsync,
    required DashboardMetrics metrics,
    required bool isLoading,
    required bool isOnline,
    required WorkstationWatcherService watcher,
  }) {
    return Scaffold(
      key: _mobileScaffoldKey,
      backgroundColor: isDark ? AppColors.backgroundDark : const Color(0xFFF8FAFC),
      appBar: AppTopBar(
        leadingType: (_selectedNavIndex != 0 || _navHistory.length > 1)
            ? AppTopBarLeadingType.back
            : AppTopBarLeadingType.menu,
        onLeadingPressed: (_selectedNavIndex != 0 || _navHistory.length > 1) ? _navigateBack : null,
        centerContent: Row(
          children: [
            if (activeWs != null) ...[
              TenantAvatar(
                iconUrl: activeWs.iconUrl,
                logoUrl: activeWs.logoUrl,
                name: activeWs.displayName,
                tenantKey: activeWs.tenantKey,
                size: 32,
                borderRadius: 8,
              ),
              const SizedBox(width: 10),
            ],
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          activeWs?.displayName ?? 'Console Dashboard',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: isDark ? AppColors.onSurfaceDark : AppColors.onSurfaceLight,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        width: 7,
                        height: 7,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: isOnline ? const Color(0xFF16A34A) : const Color(0xFFDC2626),
                        ),
                      ),
                    ],
                  ),
                  Text(
                    'Business Command Center',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      color: isDark ? AppColors.gray400 : AppColors.gray600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          AppTopBarAction(
            icon: Icons.refresh_rounded,
            tooltip: _isRefreshing ? 'Refreshing...' : 'Refresh Workspace & Telemetry',
            customWidget: _isRefreshing
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation<Color>(
                        isDark ? Colors.white : AppColors.primary,
                      ),
                    ),
                  )
                : null,
            onTap: () {
              if (!_isRefreshing) {
                _triggerRefresh();
              }
            },
          ),
          AppTopBarAction(
            icon: Icons.notifications_none_rounded,
            tooltip: 'shell.notifications'.tr(ref, fallback: 'Notifications'),
            badge: notifCount > 0
                ? AppBadge(text: '$notifCount', backgroundColor: AppColors.error)
                : null,
            onTap: () => NotificationsSheet.show(context, onNavigate: _handleNotificationAction),
          ),
          AppTopBarAction(
            icon: Icons.person_rounded,
            tooltip: 'profile.user_profile'.tr(ref, fallback: 'User Profile & Settings'),
            customWidget: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => _mobileScaffoldKey.currentState?.openEndDrawer(),
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Container(
                    width: 30,
                    height: 30,
                    decoration: BoxDecoration(
                      color: AppColors.primary,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      _getUserInitials(activeWs?.userFullName),
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 11,
                      ),
                    ),
                  ),
                  Positioned(
                    right: 0,
                    bottom: 0,
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: isOnline ? const Color(0xFF22C55E) : const Color(0xFFDC2626),
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: isDark ? AppColors.surfaceDark : Colors.white,
                          width: 1.5,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            onTap: () => _mobileScaffoldKey.currentState?.openEndDrawer(),
          ),
        ],
      ),
      drawer: AppDrawer(
        onClose: () => _mobileScaffoldKey.currentState?.closeDrawer(),
        header: _buildDesktopSidebarHeader(isDark, activeWs, isMobile: true),
        sections: _buildNavigationSections(isDark, activeWs),
        footer: _buildDesktopSidebarFooter(isDark, activeWs, isMobile: true),
      ),
      endDrawer: UserProfileEndDrawer(
        activeWorkspace: activeWs is Workspace ? activeWs : null,
        onSwitchWorkspace: () => _showMobileWorkspaceSheet(context),
        onSignOut: () => _handleSignOut(activeWs),
      ),
      body: Theme(
        data: Theme.of(context).copyWith(
          elevatedButtonTheme: ElevatedButtonThemeData(
            style: ElevatedButton.styleFrom(
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
          ),
          filledButtonTheme: FilledButtonThemeData(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
          ),
          outlinedButtonTheme: OutlinedButtonThemeData(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
          ),
        ),
        child: Stack(
          children: [
            Column(
              children: [
              updateAsync.maybeWhen(
                data: (res) => res.hasUpdate && res.updateInfo != null
                    ? UpdateBanner(updateInfo: res.updateInfo!)
                    : const SizedBox.shrink(),
                orElse: () => const SizedBox.shrink(),
              ),
              const OfflineStatusBar(),
              _buildFeatureExpirationBanner(isDark, activeWs, isMobile: true),
              // Main Active View Canvas
              Expanded(
                child: _buildActiveViewCanvas(
                  isDark: isDark,
                  isOnline: isOnline,
                  isLoading: isLoading,
                  metrics: metrics,
                  activeWs: activeWs,
                  isMobile: true,
                ),
              ),
            ],
          ),
          // Adjustable Floating Ozi AI Assistant Icon Button
          Positioned(
            left: _aiFloatingOffset?.dx,
            top: _aiFloatingOffset?.dy,
            right: _aiFloatingOffset == null ? 14 : null,
            bottom: _aiFloatingOffset == null ? 14 : null,
            child: _buildOziAiFloatingButton(isDark, isMobile: true),
          ),

          // Workstation Inactivity Countdown Warning Overlay (only when Work Mode is active)
          if (isWorkModeActive && watcher.isIdleCountdownActive && !watcher.isLocked)
            Positioned.fill(
              child: _buildInactivityCountdownOverlay(isDark, watcher),
            ),

          // Workstation Force-Lock Full-Screen Kiosk Overlay (only if active)
          if (watcher.isLocked && (activeWs?.isFeatureActive('bcp-workspace') ?? false))
            Positioned.fill(
              child: _buildWorkstationKioskLockOverlay(isDark, watcher, activeWs),
            ),

          // Full Workspace Refresh Loading Overlay
          if (_isRefreshing)
            Positioned.fill(
              child: _buildRefreshingOverlay(isDark),
            ),
        ],
        ),
      ),
      bottomNavigationBar: _buildMobileBottomBar(isDark, activeWs),
    );
  }

  // =========================================================================
  // TOP BAR (DESKTOP)
  // =========================================================================

  Widget _buildDesktopTopBar(
    BuildContext context,
    bool isDark,
    Workspace? activeWs,
    int notifCount, {
    bool isOnline = true,
  }) {
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);

    return LayoutBuilder(
      builder: (context, constraints) {
        final topBarWidth = constraints.maxWidth;

        // Progressive responsive breakpoints - tuned to eliminate all topbar pixel overflows
        final isWide = topBarWidth >= 1180;
        final isMedium = topBarWidth >= 880 && topBarWidth < 1180;
        final isCompact = topBarWidth < 880;
        final isUltraNarrow = topBarWidth < 680;

        final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
        final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

        // Adaptive search box sizing: scales gracefully with the viewport
        final double searchMaxWidth;
        final double searchMinWidth;
        if (isWide) {
          searchMaxWidth = (topBarWidth * 0.22).clamp(180.0, 320.0);
          searchMinWidth = 160.0;
        } else if (isMedium) {
          searchMaxWidth = (topBarWidth * 0.18).clamp(140.0, 200.0);
          searchMinWidth = 120.0;
        } else {
          searchMaxWidth = (topBarWidth * 0.15).clamp(90.0, 140.0);
          searchMinWidth = isUltraNarrow ? 60.0 : 80.0;
        }

        return Container(
          height: 64,
          padding: EdgeInsets.symmetric(horizontal: isCompact ? 12 : 20),
          decoration: BoxDecoration(
            color: isDark ? AppColors.surfaceDark : Colors.white,
            border: Border(bottom: BorderSide(color: borderColor, width: 1)),
          ),
          child: Row(
            children: [
              // 1. Sidebar toggle button
              IconButton(
                icon: Icon(
                  _isSidebarCollapsed ? Icons.menu_rounded : Icons.menu_open_rounded,
                  size: 20,
                  color: isDark ? AppColors.gray300 : const Color(0xFF475569),
                ),
                tooltip: _isSidebarCollapsed
                    ? 'shell.maximize_sidebar'.tr(ref, fallback: 'Maximize sidebar')
                    : 'shell.minimize_sidebar'.tr(ref, fallback: 'Minimize sidebar'),
                splashRadius: 18,
                onPressed: _toggleSidebarCollapse,
              ),
              const SizedBox(width: 4),

              // 1b. Adaptive Back Navigation Button (visible whenever navigation history has depth > 1 or not on root dashboard)
              if (_selectedNavIndex != 0 || _navHistory.length > 1) ...[
                Tooltip(
                  message: 'shell.back_previous'.tr(ref, fallback: 'Back to previous view'),
                  child: Material(
                    color: Colors.transparent,
                    child: InkWell(
                      onTap: _navigateBack,
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(
                          color: isDark ? const Color(0xFF1E293B) : const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: isDark ? AppColors.outlineDark : const Color(0xFFBFDBFE),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.arrow_back_rounded, size: 16, color: AppColors.primary),
                            const SizedBox(width: 4),
                            Text(
                              'shell.back'.tr(ref, fallback: 'Back'),
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: isDark ? Colors.white : AppColors.primary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
              ],

              // 2. Adaptive Search workspace bar
              ConstrainedBox(
                constraints: BoxConstraints(
                  minWidth: searchMinWidth <= searchMaxWidth ? searchMinWidth : searchMaxWidth,
                  maxWidth: searchMaxWidth,
                ),
                child: Container(
                  height: 38,
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  decoration: BoxDecoration(
                    color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF1F5F9),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: isDark ? Colors.transparent : const Color(0xFFE2E8F0),
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.search_rounded,
                        size: 18,
                        color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          isCompact
                              ? 'shell.search_short'.tr(ref, fallback: 'Search...')
                              : 'shell.search_placeholder'.tr(ref, fallback: 'Search workspace...'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            color: isDark ? AppColors.gray400 : const Color(0xFF94A3B8),
                          ),
                        ),
                      ),
                      if (isWide) ...[
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                          decoration: BoxDecoration(
                            color: isDark ? Colors.white10 : Colors.black.withValues(alpha: 0.06),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            'âŒ˜K',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),

              const Spacer(),

              // 3b. Desktop Console Mode Switcher (Visible to Admins / SuperAdmins)
              if (canAccessAdmin) ...[
                _buildDesktopConsoleModeSwitcher(isDark, isAdministration, isCompact: isCompact || isMedium),
                const SizedBox(width: 8),
              ],

              // 4. Central Pattern Multi-Language Switcher (compact when space is tighter)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: OzLangSwitcher(compact: !isWide),
              ),

              // 5. Utility Action Icons (Progressively responsive)
              if (isWide) ...[
                _buildTopRefreshBtn(isDark),
                _buildTopIconBtn(
                  icon: Icons.calendar_today_outlined,
                  tooltip: 'shell.calendar_schedules'.tr(ref, fallback: 'Calendar & Schedules'),
                  isDark: isDark,
                  onTap: () => _showCalendarDialog(context, isDark),
                ),
                _buildTopIconBtn(
                  icon: Icons.help_outline_rounded,
                  tooltip: 'shell.help_support'.tr(ref, fallback: 'Help & Knowledge Base'),
                  isDark: isDark,
                  onTap: () => _showHelpSupportDialog(context, isDark),
                ),
              ] else if (isMedium) ...[
                _buildTopRefreshBtn(isDark),
                _buildTopMoreMenuBtn(context, isDark),
              ] else ...[
                _buildTopMoreMenuBtn(context, isDark, includeRefresh: true),
              ],

              // AI Assistant Header Trigger (Replaces floating button to prevent blocking content)
              _buildTopAiAssistantBtn(isDark),

              // Theme Mode Toggle Icon
              _buildTopIconBtn(
                icon: isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
                tooltip: 'shell.toggle_theme'.tr(ref, fallback: 'Toggle Color Theme'),
                isDark: isDark,
                onTap: () => _toggleTheme(),
              ),

              // Notifications Icon with live counter badge
              _buildTopIconBtn(
                icon: Icons.notifications_none_rounded,
                tooltip: 'notif.title'.tr(ref, fallback: 'Notifications'),
                isDark: isDark,
                badgeCount: notifCount,
                onTap: () => NotificationsSheet.show(context, onNavigate: _handleNotificationAction),
              ),

              // 6. Live Online / Offline Presence Notice Badge (on wider views)
              if (isWide) ...[
                const SizedBox(width: 8),
                _buildOnlineOfflineStatusPill(isDark, isOnline),
              ],

              const SizedBox(width: 8),

              // 7. Responsive User Profile Pill
              Material(
                color: Colors.transparent,
                borderRadius: BorderRadius.circular(10),
                child: InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => _showUserProfileDialog(context, isDark, activeWs),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        // User Avatar with live presence dot
                        Stack(
                          clipBehavior: Clip.none,
                          children: [
                            Container(
                              width: 34,
                              height: 34,
                              decoration: BoxDecoration(
                                color: AppColors.primary,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                _getUserInitials(activeWs?.userFullName),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                            Positioned(
                              right: 0,
                              bottom: 0,
                              child: Container(
                                width: 10,
                                height: 10,
                                decoration: BoxDecoration(
                                  color: isOnline ? const Color(0xFF22C55E) : const Color(0xFFEF4444),
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: isDark ? AppColors.surfaceDark : Colors.white,
                                    width: 1.5,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),

                        // Name & Role labels (shown on wide viewports >= 1180px to prevent topbar overflow)
                        if (isWide) ...[
                          const SizedBox(width: 8),
                          ConstrainedBox(
                            constraints: const BoxConstraints(
                              maxWidth: 130,
                            ),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  activeWs?.userFullName ?? 'Workspace Admin',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w700,
                                    color: textColor,
                                  ),
                                ),
                                Text(
                                  _getUserRoleBadge(activeWs),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w500,
                                    color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  /// Dropdown menu for secondary topbar actions on compact screen widths.
  Widget _buildTopMoreMenuBtn(
    BuildContext context,
    bool isDark, {
    bool includeRefresh = false,
  }) {
    return PopupMenuButton<String>(
      icon: Icon(
        Icons.more_horiz_rounded,
        size: 20,
        color: isDark ? AppColors.gray300 : const Color(0xFF475569),
      ),
      tooltip: 'shell.more_actions'.tr(ref, fallback: 'More actions'),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      color: isDark ? AppColors.surfaceDark : Colors.white,
      onSelected: (val) {
        switch (val) {
          case 'refresh':
            _triggerRefresh();
            break;
          case 'calendar':
            _showCalendarDialog(context, isDark);
            break;
          case 'help':
            _showHelpSupportDialog(context, isDark);
            break;
        }
      },
      itemBuilder: (context) => [
        if (includeRefresh)
          PopupMenuItem(
            value: 'refresh',
            child: Row(
              children: [
                Icon(
                  Icons.refresh_rounded,
                  size: 18,
                  color: isDark ? AppColors.gray300 : const Color(0xFF475569),
                ),
                const SizedBox(width: 10),
                Text('shell.refresh_workspace'.tr(ref, fallback: 'Refresh Workspace'), style: const TextStyle(fontSize: 13)),
              ],
            ),
          ),
        PopupMenuItem(
          value: 'calendar',
          child: Row(
            children: [
              Icon(
                Icons.calendar_today_outlined,
                size: 18,
                color: isDark ? AppColors.gray300 : const Color(0xFF475569),
              ),
              const SizedBox(width: 10),
              Text('shell.calendar_schedules'.tr(ref, fallback: 'Calendar & Schedules'), style: const TextStyle(fontSize: 13)),
            ],
          ),
        ),
        PopupMenuItem(
          value: 'help',
          child: Row(
            children: [
              Icon(
                Icons.help_outline_rounded,
                size: 18,
                color: isDark ? AppColors.gray300 : const Color(0xFF475569),
              ),
              const SizedBox(width: 10),
              Text('shell.help_support'.tr(ref, fallback: 'Help & Knowledge Base'), style: const TextStyle(fontSize: 13)),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildTopRefreshBtn(bool isDark) {
    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: IconButton(
        icon: _isRefreshing
            ? SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    isDark ? Colors.white : AppColors.primary,
                  ),
                ),
              )
            : RotationTransition(
                turns: _refreshAnimController,
                child: Icon(
                  Icons.refresh_rounded,
                  size: 20,
                  color: isDark ? AppColors.gray300 : const Color(0xFF475569),
                ),
              ),
        tooltip: _isRefreshing
            ? 'shell.refreshing'.tr(ref, fallback: 'Refreshing...')
            : 'shell.refresh_title'.tr(ref, fallback: 'Refresh Workspace & Telemetry'),
        onPressed: _isRefreshing ? null : _triggerRefresh,
      ),
    );
  }

  /// <summary>
  /// Renders a full-screen semi-transparent loading overlay during active workspace refresh.
  /// Blocks interaction while displaying a modern glassmorphic status card with progress indicator.
  /// </summary>
  /// <param name="isDark">Whether dark mode is currently active.</param>
  /// <returns>A centered overlay widget with glassmorphism blur and progress feedback.</returns>
  Widget _buildRefreshingOverlay(bool isDark) {
    return AbsorbPointer(
      child: Material(
        color: Colors.transparent,
        child: Container(
          color: (isDark ? Colors.black : Colors.white).withAlpha(140),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 4, sigmaY: 4),
            child: Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 22),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.surfaceDark : Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: isDark ? AppColors.outlineDark : AppColors.outlineLight,
                    width: 1,
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withAlpha(isDark ? 80 : 30),
                      blurRadius: 24,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SizedBox(
                      width: 36,
                      height: 36,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        valueColor: AlwaysStoppedAnimation<Color>(AppColors.primary),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'shell.refreshing_workspace'.tr(ref, fallback: 'Refreshing Workspace...'),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: isDark ? Colors.white : AppColors.onBackgroundLight,
                        letterSpacing: 0.2,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'shell.sync_telemetry'.tr(ref, fallback: 'Synchronizing branding, telemetry, and metrics'),
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: isDark ? AppColors.gray400 : AppColors.gray500,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Builds a top bar icon button with an optional unread notification badge.
  /// Uses Flutter's native [Badge] widget positioned at the top-right corner of the icon
  /// to ensure the bell and action icons remain 100% visible, crisp, and unobstructed.
  Widget _buildTopIconBtn({
    required IconData icon,
    required String tooltip,
    required bool isDark,
    required VoidCallback onTap,
    int badgeCount = 0,
  }) {
    final iconColor = isDark ? AppColors.gray300 : const Color(0xFF475569);
    final iconWidget = Icon(
      icon,
      size: 20,
      color: iconColor,
    );

    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: IconButton(
        icon: badgeCount > 0
            ? Badge(
                isLabelVisible: true,
                label: Text(
                  badgeCount > 99 ? '99+' : '$badgeCount',
                  style: const TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    height: 1.0,
                  ),
                ),
                backgroundColor: AppColors.error,
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                offset: const Offset(4, -4),
                child: iconWidget,
              )
            : iconWidget,
        tooltip: tooltip,
        onPressed: onTap,
      ),
    );
  }

  // =========================================================================
  // COMMAND STRIP (Header with Refresh Telemetry & New Web Page)
  // =========================================================================

  // =========================================================================
  // SIDEBAR & DRAWER SECTIONS (Matches Angular BCC Admin Sidebar)
  // =========================================================================

  Widget _buildDesktopSidebarHeader(
    bool isDark,
    Workspace? activeWs, {
    bool isCollapsed = false,
    bool isMobile = false,
  }) {
    if (isCollapsed) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(vertical: 8),
            alignment: Alignment.center,
            child: TenantAvatar(
              iconUrl: activeWs?.iconUrl,
              logoUrl: activeWs?.logoUrl,
              name: activeWs?.displayName ?? 'Business Command Center',
              tenantKey: activeWs?.tenantKey,
              size: 34,
              borderRadius: 8,
            ),
          ),

        ],
      );
    }

    final hasLogo = activeWs?.logoUrl != null && (activeWs!.logoUrl as String).trim().isNotEmpty;
    final shiftState = ref.watch(workstationShiftProvider);
    final Color statusDotColor = shiftState.isStrictlyAtWork
        ? const Color(0xFF10B981)
        : (shiftState.isOnBreak ? const Color(0xFFD97706) : const Color(0xFF94A3B8));
    final Color statusTextColor = shiftState.isStrictlyAtWork
        ? const Color(0xFF059669)
        : (shiftState.isOnBreak ? const Color(0xFFD97706) : const Color(0xFF64748B));
    final String statusSubtitle = shiftState.isStrictlyAtWork
        ? 'At Work • Duty Active'
        : (shiftState.isOnBreak ? 'On Break • Paused' : 'Not At Work • Off Duty');

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (hasLogo)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            alignment: Alignment.centerLeft,
            child: TenantCachedImage(
              imageUrl: activeWs.logoUrl,
              tenantKey: activeWs.tenantKey,
              height: 38,
              fit: BoxFit.contain,
              fallbackWidget: Row(
                children: [
                  TenantAvatar(
                    iconUrl: activeWs.iconUrl,
                    logoUrl: activeWs.logoUrl,
                    name: activeWs.displayName,
                    tenantKey: activeWs.tenantKey,
                    size: 34,
                    borderRadius: 8,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          activeWs.displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.2,
                          ),
                        ),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 6,
                              height: 6,
                              decoration: BoxDecoration(
                                color: statusDotColor,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                statusSubtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: statusTextColor,
                                  letterSpacing: 0.2,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          )
        else
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: Row(
              children: [
                TenantAvatar(
                  iconUrl: activeWs?.iconUrl,
                  logoUrl: activeWs?.logoUrl,
                  name: activeWs?.displayName ?? 'Business Command Center',
                  tenantKey: activeWs?.tenantKey,
                  size: 34,
                  borderRadius: 8,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        activeWs?.displayName ?? 'Business Command Center',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -0.2,
                        ),
                      ),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: statusDotColor,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              statusSubtitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: statusTextColor,
                                letterSpacing: 0.2,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  /// Signs out of the current user session and returns to the organization's WorkspaceLoginScreen.
  Future<void> _handleSignOut(Workspace? activeWs) async {
    if (activeWs == null) return;
    await ref.read(workspaceStateProvider.notifier).signOutSession(activeWs.tenantKey);
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => WorkspaceLoginScreen(workspace: activeWs)),
      (route) => false,
    );
  }

  Widget _buildDesktopSidebarFooter(
    bool isDark,
    Workspace? activeWs, {
    bool isCollapsed = false,
    bool isMobile = false,
  }) {
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);

    if (isCollapsed) {
      return Container(
        padding: const EdgeInsets.only(top: 8),
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: borderColor)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const OzLangSwitcher(compact: true),
            const SizedBox(height: 4),
            IconButton(
              icon: Icon(
                Icons.help_outline_rounded,
                size: 18,
                color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
              ),
              tooltip: 'shell.help_support'.tr(ref, fallback: 'Help & Support'),
              splashRadius: 18,
              onPressed: () => _showHelpSupportDialog(context, isDark),
            ),
            const SizedBox(height: 2),
            IconButton(
              icon: Icon(
                Icons.logout_rounded,
                size: 18,
                color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
              ),
              tooltip: 'shell.sign_out'.tr(ref, fallback: 'Sign Out'),
              splashRadius: 18,
              onPressed: () => _handleSignOut(activeWs),
            ),
            const SizedBox(height: 6),
            Tooltip(
              message: 'shell.powered_by'.tr(ref, fallback: 'Business Command Center'),
              child: Image.asset(
                isDark ? 'assets/images/oz-logo-white.png' : 'assets/images/oz-logo.png',
                width: 16,
                height: 16,
                errorBuilder: (context, error, stackTrace) => const Icon(
                  Icons.bolt_rounded,
                  size: 16,
                  color: AppColors.primary,
                ),
              ),
            ),
            const SizedBox(height: 4),
          ],
        ),
      );
    }

    if (isMobile) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: borderColor)),
        ),
        child: Row(
          children: [
            Image.asset(
              isDark ? 'assets/images/oz-logo-white.png' : 'assets/images/oz-logo.png',
              width: 16,
              height: 16,
              errorBuilder: (context, error, stackTrace) => const Icon(
                Icons.bolt_rounded,
                size: 16,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'shell.powered_by'.tr(ref, fallback: 'Business Command Center'),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.only(top: 8),
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: borderColor)),
      ),
      child: Column(
        children: [
          // Language Switcher Row in Drawer
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'shell.select_language'.tr(ref, fallback: 'Language'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                const OzLangSwitcher(),
              ],
            ),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(
                child: TextButton.icon(
                  onPressed: () => _showHelpSupportDialog(context, isDark),
                  icon: const Icon(Icons.help_outline_rounded, size: 14),
                  label: Text(
                    'shell.help_support'.tr(ref, fallback: 'Help & Support'),
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                  ),
                  style: TextButton.styleFrom(
                    alignment: Alignment.centerLeft,
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                  ),
                ),
              ),
              IconButton(
                icon: const Icon(Icons.logout_rounded, size: 16),
                tooltip: 'shell.sign_out'.tr(ref, fallback: 'Sign Out'),
                onPressed: () => _handleSignOut(activeWs),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                '${activeWs?.displayName ?? 'Workspace'} • Command Center',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  List<AppDrawerSection> _buildNavigationSections(bool isDark, Workspace? activeWs) {
    final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
    final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

    if (isAdministration) {
      return _buildAdminConsoleSections(isDark, activeWs);
    }

    return _buildUsersWorkspaceSections(isDark, activeWs);
  }

  void _closeMobileDrawer() {
    if (_mobileScaffoldKey.currentState?.isDrawerOpen ?? false) {
      _mobileScaffoldKey.currentState?.closeDrawer();
    }
  }

  /// Builds the exact Administration Console navigation tree matching Web Admin Canonical Navigation:
  /// 1. CENTRAL COMMAND (Console Dashboard)
  /// 2. USER MANAGEMENT (User Directory 7 sub-items, Identity & Access Control 4 sub-items)
  /// 3. MY ACCOUNT (Manage My Account 6 sub-items)
  /// 4. WORKFORCE & SHIFTS (Modular feature: Staff Rota & Attendance Monitor)
  /// 5. WORKSPACE (Desktop Workstation Station Supervisor)
  /// 6. BILLING & SUBSCRIPTIONS (Subscription Plans, Subscriptions & Invoices)
  /// 7. SETTINGS & AUDIT (System Settings, Security Audit, Diagnostic Error Codes)
  List<AppDrawerSection> _buildAdminConsoleSections(bool isDark, Workspace? activeWs) {
    final clientCfg = ref.watch(clientConfigProvider).valueOrNull;
    final userTermSingular = (clientCfg?.internalUserTermSingular.trim().isNotEmpty == true)
        ? clientCfg!.internalUserTermSingular.trim()
        : 'User';
    final userTermPlural = (clientCfg?.internalUserTermPlural.trim().isNotEmpty == true)
        ? clientCfg!.internalUserTermPlural.trim()
        : 'Users';

    final rawAlias = activeWs?.categoryAlias?.trim();
    final categoryAlias = (rawAlias != null && rawAlias.isNotEmpty && rawAlias != 'User Categories')
        ? rawAlias
        : '$userTermSingular Categories';

    return [
      // 1. CENTRAL COMMAND
      AppDrawerSection(
        title: 'CENTRAL COMMAND',
        infoTooltip: 'Executive Command & Overview',
        items: [
          AppDrawerItem(
            icon: Icons.dashboard_outlined,
            title: 'nav.console_dashboard'.tr(ref, fallback: 'Console Dashboard'),
            isSelected: _selectedNavIndex == 0,
            onTap: () {
              _navigateToTab(0, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
        ],
      ),

      // 2. USER MANAGEMENT (Central Dual-Terminology governed)
      AppDrawerSection(
        title: '${userTermSingular.toUpperCase()} MANAGEMENT',
        infoTooltip: 'Directory, Roles, Policies & Onboarding',
        items: [
          // 1. Directory (expandable)
          AppDrawerItem(
            icon: Icons.groups_rounded,
            title: '$userTermSingular Directory',
            initiallyExpanded: _selectedNavIndex >= 0 && _selectedNavIndex <= 6,
            subItems: [
              AppDrawerSubItem(
                icon: Icons.analytics_outlined,
                title: 'adm.dashboard_overview'.tr(ref, fallback: 'Dashboard Overview'),
                isSelected: _selectedNavIndex == 0,
                onTap: () {
                  _navigateToTab(0, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.people_outline,
                title: 'All $userTermPlural',
                isSelected: _selectedNavIndex == 1,
                onTap: () {
                  _navigateToTab(1, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.category_outlined,
                title: categoryAlias,
                isSelected: _selectedNavIndex == 2,
                onTap: () {
                  _navigateToTab(2, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.dynamic_form_outlined,
                title: 'Registration Form Builder',
                isSelected: _selectedNavIndex == 3,
                onTap: () {
                  _navigateToTab(3, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.branding_watermark_outlined,
                title: 'adm.auth_page_setup'.tr(ref, fallback: 'Auth Page Setup'),
                isSelected: _selectedNavIndex == 4,
                onTap: () {
                  _navigateToTab(4, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.leaderboard_outlined,
                title: 'nav.kpis_leaderboard'.tr(ref, fallback: 'KPIs & Leaderboard'),
                isSelected: _selectedNavIndex == 5,
                onTap: () {
                  _navigateToTab(5, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.tune_outlined,
                title: '$userTermSingular Settings',
                isSelected: _selectedNavIndex == 6,
                onTap: () {
                  _navigateToTab(6, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
            ],
          ),

          // 2. Identity & Access Control (expandable)
          AppDrawerItem(
            icon: Icons.admin_panel_settings_outlined,
            title: 'nav.identity_control'.tr(ref, fallback: 'Identity & Access Control'),
            initiallyExpanded: _selectedNavIndex >= 7 && _selectedNavIndex <= 10,
            subItems: [
              AppDrawerSubItem(
                icon: Icons.shield_outlined,
                title: 'nav.identity_dashboard'.tr(ref, fallback: 'Identity Dashboard'),
                isSelected: _selectedNavIndex == 7,
                onTap: () {
                  _navigateToTab(7, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.vpn_key_outlined,
                title: 'nav.roles_permissions'.tr(ref, fallback: 'Roles & Permissions'),
                isSelected: _selectedNavIndex == 8,
                onTap: () {
                  _navigateToTab(8, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.mail_outline,
                title: '$userTermSingular Invitations',
                isSelected: _selectedNavIndex == 9,
                onTap: () {
                  _navigateToTab(9, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.lock_outline,
                title: 'nav.global_policies'.tr(ref, fallback: 'Global Security Policies'),
                isSelected: _selectedNavIndex == 10,
                onTap: () {
                  _navigateToTab(10, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
            ],
          ),
        ],
      ),

      // 3. MY ACCOUNT (Administrator Self-Service)
      AppDrawerSection(
        title: 'nav.my_account'.tr(ref, fallback: 'MY ACCOUNT').toUpperCase(),
        items: [
          AppDrawerItem(
            icon: Icons.manage_accounts_outlined,
            title: 'profile.manage_account'.tr(ref, fallback: 'Manage My Account'),
            initiallyExpanded: (_selectedNavIndex >= 11 && _selectedNavIndex <= 15) || _selectedNavIndex == 20,
            subItems: [
              AppDrawerSubItem(
                icon: Icons.person_outline,
                title: 'nav.my_profile'.tr(ref, fallback: 'My Profile & Dossier'),
                isSelected: _selectedNavIndex == 11,
                onTap: () {
                  _navigateToTab(11, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.password_outlined,
                title: 'account.tab_password'.tr(ref, fallback: 'Change Password'),
                isSelected: _selectedNavIndex == 12,
                onTap: () {
                  _navigateToTab(12, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.security_outlined,
                title: 'account.tab_2fa'.tr(ref, fallback: '2FA Security'),
                isSelected: _selectedNavIndex == 13,
                onTap: () {
                  _navigateToTab(13, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.devices_outlined,
                title: 'account.tab_devices'.tr(ref, fallback: 'Manage Devices'),
                isSelected: _selectedNavIndex == 14,
                onTap: () {
                  _navigateToTab(14, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.history_outlined,
                title: 'account.tab_activity'.tr(ref, fallback: 'My Activity'),
                isSelected: _selectedNavIndex == 15,
                onTap: () {
                  _navigateToTab(15, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
              AppDrawerSubItem(
                icon: Icons.verified_user_outlined,
                title: 'account.tab_roles'.tr(ref, fallback: 'Roles & Privileges'),
                isSelected: _selectedNavIndex == 20,
                onTap: () {
                  _navigateToTab(20, clearHistory: true);
                  _closeMobileDrawer();
                },
              ),
            ],
          ),
        ],
      ),

      // 4. MODULAR FEATURES & EXTENSIONS: PEOPLE & COMMUNITY (bcp-committees)
      if (activeWs != null && activeWs.isFeatureActive('bcp-committees'))
        AppDrawerSection(
          title: 'PEOPLE & COMMUNITY',
          infoTooltip: 'Groups, Sub-Units, Minutes & Dynamic Extra-Info Forms',
          items: [
            AppDrawerItem(
              icon: Icons.groups_rounded,
              title: ref.watch(committeesProvider).aliases.aliasPlural,
              initiallyExpanded: _selectedNavIndex >= 30 && _selectedNavIndex <= 37,
              subItems: [
                AppDrawerSubItem(
                  icon: Icons.space_dashboard_outlined,
                  title: 'Dashboard',
                  isSelected: _selectedNavIndex == 35,
                  onTap: () {
                    _navigateToTab(35, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
                AppDrawerSubItem(
                  icon: Icons.format_list_bulleted_rounded,
                  title: 'Manage ${ref.watch(committeesProvider).aliases.aliasPlural}',
                  isSelected: _selectedNavIndex == 30,
                  onTap: () {
                    _navigateToTab(30, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
                AppDrawerSubItem(
                  icon: Icons.how_to_reg_outlined,
                  title: 'Registrations & Intake',
                  isSelected: _selectedNavIndex == 31,
                  onTap: () {
                    _navigateToTab(31, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
                AppDrawerSubItem(
                  icon: Icons.description_outlined,
                  title: 'Meeting Reports',
                  isSelected: _selectedNavIndex == 32,
                  onTap: () {
                    _navigateToTab(32, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
                AppDrawerSubItem(
                  icon: Icons.dynamic_form_outlined,
                  title: 'Extra-Info Forms',
                  isSelected: _selectedNavIndex == 33,
                  onTap: () {
                    _navigateToTab(33, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
                AppDrawerSubItem(
                  icon: Icons.tune_rounded,
                  title: 'Settings',
                  isSelected: _selectedNavIndex == 34,
                  onTap: () {
                    _navigateToTab(34, clearHistory: true);
                    _closeMobileDrawer();
                  },
                ),
              ],
            ),
          ],
        )
      else if (activeWs != null && (activeWs.isFeatureExpired('bcp-committees') || activeWs.licensedFeatures.contains('bcp-committees-expired')))
        AppDrawerSection(
          title: 'PEOPLE & COMMUNITY',
          infoTooltip: 'Feature Expired — Renew in Billing',
          items: [
            AppDrawerItem(
              icon: Icons.groups_rounded,
              title: ref.watch(committeesProvider).aliases.aliasPlural,
              isSelected: false,
              trailing: const Icon(Icons.lock_outline, size: 16, color: Color(0xFFEA580C)),
              onTap: () {
                _navigateToTab(22, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
          ],
        ),

      // 5. MODULAR FEATURES & EXTENSIONS: WORKFORCE & SHIFTS (bcp-staff-rota & bcp-attendance-tracking)
      if (activeWs != null && (activeWs.isFeatureActive('bcp-staff-rota') || activeWs.isFeatureActive('bcp-attendance-tracking')))
        AppDrawerSection(
          title: 'WORKFORCE & SHIFTS',
          infoTooltip: '$userTermSingular Rota, 24/7 Overnight Shifts, Client Sites & GPS Duty Monitor',
          items: [
            AppDrawerItem(
              icon: Icons.calendar_month_rounded,
              title: 'Workforce, Shifts & Rotas',
              initiallyExpanded: _selectedNavIndex == 40 || _selectedNavIndex == 41,
              subItems: [
                if (activeWs.isFeatureActive('bcp-staff-rota'))
                  AppDrawerSubItem(
                    icon: Icons.calendar_month_outlined,
                    title: 'Rota Calendar & Shifts',
                    isSelected: _selectedNavIndex == 40,
                    onTap: () {
                      _navigateToTab(40, clearHistory: true);
                      _closeMobileDrawer();
                    },
                  ),
                if (activeWs.isFeatureActive('bcp-attendance-tracking'))
                  AppDrawerSubItem(
                    icon: Icons.radar_outlined,
                    title: 'Live Duty & Attendance',
                    isSelected: _selectedNavIndex == 41,
                    onTap: () {
                      _navigateToTab(41, clearHistory: true);
                      _closeMobileDrawer();
                    },
                  ),
              ],
            ),
          ],
        )
      else if (activeWs != null && (activeWs.isFeatureExpired('bcp-staff-rota') || activeWs.licensedFeatures.contains('bcp-staff-rota-expired')))
        AppDrawerSection(
          title: 'WORKFORCE & SHIFTS',
          infoTooltip: 'Feature Expired — Renew in Billing',
          items: [
            AppDrawerItem(
              icon: Icons.calendar_month_rounded,
              title: 'Workforce, Shifts & Rotas',
              isSelected: false,
              trailing: const Icon(Icons.lock_outline, size: 16, color: Color(0xFFEA580C)),
              onTap: () {
                _navigateToTab(22, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
          ],
        ),

      // 6. MODULAR FEATURES & EXTENSIONS: WORKSPACE (Desktop Workstation — Windows/macOS/Linux)
      if (!kIsWeb && (Platform.isWindows || Platform.isMacOS || Platform.isLinux))
        AppDrawerSection(
          title: 'WORKSPACE',
          onInfoTap: () {},
          infoTooltip: 'Station Enforcement & Background Application Supervisor',
          items: [
            AppDrawerItem(
              icon: Icons.desktop_windows_outlined,
              title: 'Workspace',
              isSelected: _selectedNavIndex == 25,
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: (activeWs?.isFeatureActive('bcp-workspace') ?? false)
                      ? const Color(0xFF10B981)
                      : const Color(0xFF6B7280),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  (activeWs?.isFeatureActive('bcp-workspace') ?? false) ? 'LIVE' : 'ADD-ON',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.5,
                  ),
                ),
              ),
              onTap: () {
                _navigateToTab(25, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
          ],
        ),

      // 6b. MODULAR FEATURES & EXTENSIONS: STORE (bcp-store-ecommerce)
      if (activeWs != null && activeWs.isFeatureActive('bcp-store-ecommerce'))
        AppDrawerSection(
          title: 'STORE',
          infoTooltip: 'Storefront Catalog, Counter POS, Orders & Delivery',
          items: [
            AppDrawerItem(
              icon: Icons.storefront_outlined,
              title: 'Store',
              isSelected: false,
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: const Color(0xFF0050E5),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Text(
                  'LIVE',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.5,
                  ),
                ),
              ),
              onTap: () {
                _closeMobileDrawer();
              },
            ),
          ],
        ),

      // 7. BILLING & SUBSCRIPTIONS
      AppDrawerSection(
        title: 'BILLING & SUBSCRIPTIONS',
        onInfoTap: () {},
        infoTooltip: 'Billing, Add-on Features & Invoices Management',
        items: [
          AppDrawerItem(
            icon: Icons.extension_outlined,
            title: 'Subscription Plans',
            isSelected: _selectedNavIndex == 21,
            trailing: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: const Color(0xFFEA580C),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Text(
                'LIVE',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            onTap: () {
              _navigateToTab(21, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerItem(
            icon: Icons.receipt_long_outlined,
            title: 'Subscriptions & Invoices',
            isSelected: _selectedNavIndex == 22,
            onTap: () {
              _navigateToTab(22, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
        ],
      ),

      // 8. SETTINGS & AUDIT
      AppDrawerSection(
        title: 'SETTINGS & AUDIT',
        onInfoTap: () {},
        infoTooltip: 'Audit Trail and Diagnostic Code Reference',
        items: [
          AppDrawerItem(
            icon: Icons.settings_outlined,
            title: 'System Settings',
            isSelected: _selectedNavIndex == 6,
            onTap: () {
              _navigateToTab(6, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerItem(
            icon: Icons.security_outlined,
            title: 'Security Audit',
            isSelected: _selectedNavIndex == 23,
            trailing: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: const Color(0xFFEA580C),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Text(
                'LIVE',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            onTap: () {
              _navigateToTab(23, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerItem(
            icon: Icons.menu_book_outlined,
            title: 'Error Codes',
            isSelected: _selectedNavIndex == 24,
            onTap: () {
              _navigateToTab(24, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
        ],
      ),

    ];
  }

  /// Builds the Personal Workspace Hub navigation tree for members.
  /// Strict Enterprise Architecture:
  /// - Default Menus: ONLY Dashboard ('Workspace Home') and 'Manage My Account'
  /// - Modular Features: NEVER show in member menu unless active/licensed on the administrator end
  /// - Features are expandable dropdown accordions (matching Manage My Account)
  /// - Sorting: 1. Dashboard -> 2. People & Community (dropdown) -> 3. Workspace -> 4. Manage My Account (dropdown)
  List<AppDrawerSection> _buildUsersWorkspaceSections(bool isDark, Workspace? activeWs) {
    final memberIndex = _selectedNavIndex >= 100 ? _selectedNavIndex - 100 : _selectedNavIndex;

    final memberItems = <AppDrawerItem>[
      // 1. Dashboard - ALWAYS present by default
      AppDrawerItem(
        icon: Icons.space_dashboard_outlined,
        title: 'Dashboard',
        isSelected: memberIndex == 0,
        onTap: () {
          _navigateToTab(0, clearHistory: true);
          _closeMobileDrawer();
        },
      ),
    ];

    // 2. Modular Feature Suite: bcp-committees in Member workspace (Expandable Dropdown)
    if (activeWs != null && activeWs.isFeatureActive('bcp-committees')) {
      final committeeAliases = ref.watch(committeesProvider).aliases;
      memberItems.add(
        AppDrawerItem(
          icon: Icons.groups_rounded,
          title: committeeAliases.aliasPlural,
          initiallyExpanded: memberIndex >= 10 && memberIndex <= 14,
          subItems: [
            AppDrawerSubItem(
              icon: Icons.people_alt_outlined,
              title: 'My ${committeeAliases.aliasPlural}',
              isSelected: memberIndex == 10 || memberIndex == 13,
              onTap: () {
                _navigateToTab(110, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
            AppDrawerSubItem(
              icon: Icons.explore_outlined,
              title: 'Browse & Join',
              isSelected: memberIndex == 11,
              onTap: () {
                _navigateToTab(111, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
            AppDrawerSubItem(
              icon: Icons.edit_note_rounded,
              title: 'Compose Meeting Report',
              isSelected: memberIndex == 12,
              onTap: () {
                _navigateToTab(112, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
            AppDrawerSubItem(
              icon: Icons.cloud_done_outlined,
              title: 'Connected Cloud Docs',
              isSelected: memberIndex == 14,
              onTap: () {
                _navigateToTab(114, clearHistory: true);
                _closeMobileDrawer();
              },
            ),
          ],
        ),
      );
    } else if (activeWs != null && (activeWs.isFeatureExpired('bcp-committees') || activeWs.licensedFeatures.contains('bcp-committees-expired'))) {
      memberItems.add(
        AppDrawerItem(
          icon: Icons.groups_rounded,
          title: ref.watch(committeesProvider).aliases.aliasPlural,
          isSelected: false,
          trailing: const Icon(Icons.lock_outline, size: 16, color: Color(0xFFEA580C)),
          onTap: () {
            _navigateToTab(22, clearHistory: true);
            _closeMobileDrawer();
          },
        ),
      );
    }

    // 2B. Modular Feature Suite: bcp-staff-rota & bcp-attendance-tracking in Member workspace
    if (activeWs != null && activeWs.isFeatureActive('bcp-staff-rota')) {
      memberItems.add(
        AppDrawerItem(
          icon: Icons.event_note_rounded,
          title: 'My Shifts & Rota',
          isSelected: memberIndex == 20,
          onTap: () {
            _navigateToTab(120, clearHistory: true);
            _closeMobileDrawer();
          },
        ),
      );
    }
    if (activeWs != null && activeWs.isFeatureActive('bcp-attendance-tracking')) {
      memberItems.add(
        AppDrawerItem(
          icon: Icons.timer_rounded,
          title: 'Duty Clock & Geofence',
          isSelected: memberIndex == 21,
          onTap: () {
            _navigateToTab(121, clearHistory: true);
            _closeMobileDrawer();
          },
        ),
      );
    }

    // 3. Modular Feature Suite: bcp-workspace (Station Gatekeeper / Shift Tracker)
    // Strictly placed BELOW People & Community per Canonical Hierarchy
    final isDesktopOS = !kIsWeb && (Platform.isWindows || Platform.isMacOS || Platform.isLinux);
    if (isDesktopOS && activeWs != null && activeWs.isFeatureActive('bcp-workspace')) {
      memberItems.add(
        AppDrawerItem(
          icon: Icons.desktop_windows_outlined,
          title: 'Workspace',
          isSelected: memberIndex == 7,
          onTap: () {
            _navigateToTab(7, clearHistory: true);
            _closeMobileDrawer();
          },
        ),
      );
    }

    // 4. Manage My Account (expandable) - ALWAYS present by default
    memberItems.add(
      AppDrawerItem(
        icon: Icons.manage_accounts_outlined,
        title: 'profile.manage_account'.tr(ref, fallback: 'Manage My Account'),
        initiallyExpanded: memberIndex >= 1 && memberIndex <= 6,
        subItems: [
          AppDrawerSubItem(
            icon: Icons.person_outline,
            title: 'nav.my_profile'.tr(ref, fallback: 'My Profile & Dossier'),
            isSelected: memberIndex == 1,
            onTap: () {
              _navigateToTab(1, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerSubItem(
            icon: Icons.password_outlined,
            title: 'account.tab_password'.tr(ref, fallback: 'Change Password'),
            isSelected: memberIndex == 2,
            onTap: () {
              _navigateToTab(2, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerSubItem(
            icon: Icons.security_outlined,
            title: 'account.tab_2fa'.tr(ref, fallback: '2FA Security'),
            isSelected: memberIndex == 3,
            onTap: () {
              _navigateToTab(3, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerSubItem(
            icon: Icons.devices_outlined,
            title: 'account.tab_devices'.tr(ref, fallback: 'Manage Devices'),
            isSelected: memberIndex == 4,
            onTap: () {
              _navigateToTab(4, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerSubItem(
            icon: Icons.history_outlined,
            title: 'account.tab_activity'.tr(ref, fallback: 'My Activity'),
            isSelected: memberIndex == 5,
            onTap: () {
              _navigateToTab(5, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
          AppDrawerSubItem(
            icon: Icons.verified_user_outlined,
            title: 'account.tab_roles'.tr(ref, fallback: 'Roles & Privileges'),
            isSelected: memberIndex == 6,
            onTap: () {
              _navigateToTab(6, clearHistory: true);
              _closeMobileDrawer();
            },
          ),
        ],
      ),
    );

    final clientCfg = ref.watch(clientConfigProvider).valueOrNull;
    final userTermSingular = (clientCfg?.internalUserTermSingular.trim().isNotEmpty == true)
        ? clientCfg!.internalUserTermSingular.trim()
        : 'User';

    return [
      AppDrawerSection(
        title: '${userTermSingular.toUpperCase()} WORKSPACE',
        items: memberItems,
      ),
    ];
  }

  /// Renders the active sub-feature view corresponding to the active mode and selected menu index.
  Widget _buildActiveViewCanvas({
    required bool isDark,
    required bool isOnline,
    required bool isLoading,
    required DashboardMetrics metrics,
    required Workspace? activeWs,
    bool isMobile = false,
  }) {
    return KeyedSubtree(
      key: ValueKey('active_canvas_${_selectedNavIndex}_$_activeCanvasRefreshTick'),
      child: _buildActiveViewContent(
        isDark: isDark,
        isOnline: isOnline,
        isLoading: isLoading,
        metrics: metrics,
        activeWs: activeWs,
        isMobile: isMobile,
      ),
    );
  }

  /// Inner content selector for the active sub-feature canvas.
  Widget _buildActiveViewContent({
    required bool isDark,
    required bool isOnline,
    required bool isLoading,
    required DashboardMetrics metrics,
    required Workspace? activeWs,
    bool isMobile = false,
  }) {
    final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
    final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

    if (isAdministration) {
      switch (_selectedNavIndex) {
        case 0:
          return UserDashboardOverviewView(
            workspace: activeWs,
            onNavigateToTab: (idx, {filterStatus}) => _navigateToTab(idx, filterStatus: filterStatus),
          );
        case 1:
          return AllMembersView(
            workspace: activeWs,
            initialStatusFilter: _activeStatusFilter,
            initialCategoryFilter: _activeCategoryFilter,
            onNavigateToTab: (idx) => _navigateToTab(idx),
            onNavigateBack: _navigateBack,
            onNavigateToMemberDetails: _navigateToMemberDetails,
            onNavigateToMemberEdit: _navigateToMemberEdit,
          );
        case 2:
          return UserCategoriesView(
            workspace: activeWs,
            onNavigateToTab: (idx, {categoryFilter}) => _navigateToTab(idx, categoryFilter: categoryFilter),
            onNavigateBack: _navigateBack,
          );
        case 3:
          return RegistrationFormBuilderView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
            onNavigateBack: _navigateBack,
          );
        case 4:
          return AuthPageSetupView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
            onNavigateBack: _navigateBack,
          );
        case 5:
          return KpisLeaderboardView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
            onNavigateBack: _navigateBack,
          );
        case 6:
          return UserSettingsView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
            onNavigateBack: _navigateBack,
          );
        case 7:
          return IdentityDashboardView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
          );
        case 8:
          return RolesPermissionsView(
            workspace: activeWs,
            onNavigateToTab: (idx) => _navigateToTab(idx),
          );
        case 9:
          return MemberInvitationsView(
            workspace: activeWs,
            onNavigateToCreate: () => _navigateToTab(19),
          );
        case 10:
          return GlobalSecurityPoliciesView(workspace: activeWs);
        case 11:
          return MyAccountProfileView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 12:
          return ChangePasswordView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 13:
          return TwoFactorSecurityView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 14:
          return ManageDevicesView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 15:
          return LoginActivityView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 16:
          return UserCreateView(
            workspace: activeWs,
            onNavigateBack: _navigateBack,
            onUserCreated: () => _navigateToTab(1, clearHistory: true),
          );
        case 17:
          return UserDetailsView(
            workspace: activeWs,
            member: _selectedMember ?? {},
            onNavigateBack: _navigateBack,
            onNavigateToEdit: (m) => _navigateToMemberEdit(m),
            onNavigateToTab: (idx) => _navigateToTab(idx),
          );
        case 18:
          return UserEditView(
            workspace: activeWs,
            member: _selectedMember ?? {},
            onNavigateBack: _navigateBack,
            onUserUpdated: () => _navigateToTab(1, clearHistory: true),
          );
        case 19:
          return MemberInvitationCreateView(
            workspace: activeWs,
            onNavigateBack: _navigateBack,
            onInvitationCreated: () => _navigateToTab(9, clearHistory: true),
          );
        case 20:
          return AccountRolesPrivilegesView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabAdmin,
          );
        case 21:
          return SubscriptionPlansView(
            workspace: activeWs,
            onNavigateToSubscriptions: () => _navigateToTab(22),
            onOpenInvoice: (invId) => _navigateToTab(22),
          );
        case 22:
          return SubscriptionsInvoicesView(
            workspace: activeWs,
            onNavigateToPlans: () => _navigateToTab(21),
          );
        case 23:
          return SecurityAuditLogsView(workspace: activeWs);
        case 24:
          return ErrorCodesView(workspace: activeWs);
        case 25:
          return WorkstationView(workspace: activeWs);
        case 30:
          return CommitteesManageView(
            workspace: activeWs,
            onOpenCommitteeDetail: (id) {
              setState(() => _selectedCommitteeId = id);
              _navigateToTab(36);
            },
          );
        case 31:
          return CommitteesRegistrationsView(workspace: activeWs);
        case 32:
          return CommitteesReportsAdminView(workspace: activeWs);
        case 33:
          return CommitteesFormsView(workspace: activeWs);
        case 34:
          return CommitteesSettingsView(workspace: activeWs);
        case 35:
          return CommitteesAdminDashboardView(
            workspace: activeWs,
            onNavigateToTab: (idx) {
              if (idx == 1) _navigateToTab(30);
              if (idx == 2) _navigateToTab(31);
              if (idx == 3) _navigateToTab(32);
            },
          );
        case 36:
          return CommitteesDetailView(
            committeeId: _selectedCommitteeId ?? '',
            workspace: activeWs,
            onNavigateBack: _navigateBack,
            onComposeReport: () => _navigateToTab(37),
          );
        case 37:
          return CommitteesReportComposerView(
            workspace: activeWs,
            initialCommitteeId: _selectedCommitteeId,
            onNavigateBack: _navigateBack,
          );
        case 40:
          return const WorkforceRosterScreen();
        case 41:
          return const WorkforceAdminMonitorScreen();
        default:
          return UserDashboardOverviewView(workspace: activeWs);
      }
    } else {
      // Member mode
      final memberIndex = _selectedNavIndex >= 100 ? _selectedNavIndex - 100 : _selectedNavIndex;
      switch (memberIndex) {
        case 0:
          return WorkspaceHomeView(
            workspace: activeWs,
            onNavigate: (idx) => _navigateToTab(idx >= 100 ? idx - 100 : idx),
          );
        case 1:
          return MyAccountProfileView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 2:
          return ChangePasswordView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 3:
          return TwoFactorSecurityView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 4:
          return ManageDevicesView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 5:
          return LoginActivityView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 6:
          return AccountRolesPrivilegesView(
            workspace: activeWs,
            onSelectTab: _handleAccountTabMember,
          );
        case 7:
          if (activeWs != null && activeWs.isFeatureActive('bcp-workspace')) {
            return WorkstationView(workspace: activeWs);
          }
          return WorkspaceHomeView(
            workspace: activeWs,
            onNavigate: (idx) => _navigateToTab(idx >= 100 ? idx - 100 : idx),
          );
        case 10:
          return CommitteesMemberHubView(
            workspace: activeWs,
            onOpenCommitteeDetail: (id) {
              setState(() => _selectedCommitteeId = id);
              _navigateToTab(113);
            },
            onNavigateToDiscover: () => _navigateToTab(111),
            onNavigateToComposeReport: () => _navigateToTab(112),
          );
        case 11:
          return CommitteesDiscoverView(
            workspace: activeWs,
            onOpenCommitteeDetail: (id) {
              setState(() => _selectedCommitteeId = id);
              _navigateToTab(113);
            },
            onNavigateToHub: () => _navigateToTab(110),
          );
        case 12:
          return CommitteesReportComposerView(
            workspace: activeWs,
            initialCommitteeId: _selectedCommitteeId,
            onNavigateBack: () => _navigateToTab(110),
          );
        case 13:
          return CommitteesDetailView(
            committeeId: _selectedCommitteeId ?? '',
            workspace: activeWs,
            onNavigateBack: () => _navigateToTab(110),
            onComposeReport: () => _navigateToTab(112),
          );
        case 14:
          return CommitteesCloudVaultView(
            workspace: activeWs,
            onNavigateBack: () => _navigateToTab(110),
          );
        case 20:
          return const WorkforceRosterScreen();
        case 21:
          return const WorkforceClockScreen();
        default:
          return WorkspaceHomeView(
            workspace: activeWs,
            onNavigate: (idx) => setState(() => _selectedNavIndex = idx >= 100 ? idx - 100 : idx),
          );
      }
    }
  }

  Widget _buildMobileBottomBar(bool isDark, Workspace? activeWs) {
    final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
    final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

    final items = isAdministration
        ? [
            BottomNavigationBarItem(
              icon: Icon(Icons.dashboard_outlined),
              activeIcon: Icon(Icons.dashboard_rounded),
              label: 'ui.tab_overview'.tr(ref, fallback: 'Overview'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.people_outline),
              activeIcon: Icon(Icons.people_rounded),
              label: 'ui.tab_members'.tr(ref, fallback: 'Members'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.shield_outlined),
              activeIcon: Icon(Icons.shield_rounded),
              label: 'ui.tab_identity'.tr(ref, fallback: 'Identity'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.manage_accounts_outlined),
              activeIcon: Icon(Icons.manage_accounts_rounded),
              label: 'ui.tab_account'.tr(ref, fallback: 'Account'),
            ),
          ]
        : [
            BottomNavigationBarItem(
              icon: Icon(Icons.space_dashboard_outlined),
              activeIcon: Icon(Icons.space_dashboard_rounded),
              label: 'ui.tab_home'.tr(ref, fallback: 'Home'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.person_outline),
              activeIcon: Icon(Icons.person_rounded),
              label: 'ui.tab_account'.tr(ref, fallback: 'Account'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.security_outlined),
              activeIcon: Icon(Icons.security_rounded),
              label: 'ui.tab_security'.tr(ref, fallback: 'Security'),
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.devices_outlined),
              activeIcon: Icon(Icons.devices_rounded),
              label: 'ui.tab_devices'.tr(ref, fallback: 'Devices'),
            ),
          ];

    int currentBottomIndex = 0;
    if (isAdministration) {
      if (_selectedNavIndex >= 0 && _selectedNavIndex <= 6) {
        currentBottomIndex = _selectedNavIndex == 1 ? 1 : 0;
      } else if (_selectedNavIndex >= 7 && _selectedNavIndex <= 10) {
        currentBottomIndex = 2;
      } else if (_selectedNavIndex >= 11 && _selectedNavIndex <= 15) {
        currentBottomIndex = 3;
      }
    } else {
      final mIdx = _selectedNavIndex >= 100 ? _selectedNavIndex - 100 : _selectedNavIndex;
      if (mIdx == 0) {
        currentBottomIndex = 0;
      } else if (mIdx == 1 || mIdx == 2 || mIdx == 5) {
        currentBottomIndex = 1;
      } else if (mIdx == 3) {
        currentBottomIndex = 2;
      } else if (mIdx == 4) {
        currentBottomIndex = 3;
      }
    }

    return Container(
      decoration: BoxDecoration(
        color: isDark ? AppColors.surfaceDark : Colors.white,
        border: Border(
          top: BorderSide(
            color: isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0),
          ),
        ),
      ),
      child: BottomNavigationBar(
        currentIndex: currentBottomIndex.clamp(0, items.length - 1),
        onTap: (index) {
          if (isAdministration) {
            switch (index) {
              case 0:
                setState(() => _selectedNavIndex = 0);
                break;
              case 1:
                setState(() => _selectedNavIndex = 1);
                break;
              case 2:
                setState(() => _selectedNavIndex = 7);
                break;
              case 3:
                setState(() => _selectedNavIndex = 11);
                break;
            }
          } else {
            switch (index) {
              case 0:
                setState(() => _selectedNavIndex = 0);
                break;
              case 1:
                setState(() => _selectedNavIndex = 1);
                break;
              case 2:
                setState(() => _selectedNavIndex = 3);
                break;
              case 3:
                setState(() => _selectedNavIndex = 4);
                break;
            }
          }
        },
        backgroundColor: Colors.transparent,
        elevation: 0,
        selectedItemColor: AppColors.primary,
        unselectedItemColor: isDark ? AppColors.gray400 : const Color(0xFF64748B),
        type: BottomNavigationBarType.fixed,
        selectedFontSize: 11,
        unselectedFontSize: 11,
        items: items,
      ),
    );
  }

  /// Feature Expiration Alert Banner visible strictly to administrators in Administration mode.
  Widget _buildFeatureExpirationBanner(bool isDark, Workspace? activeWs, {bool isMobile = false}) {
    // Disabled: Avoid displaying permanent intrusive admin notice across views
    return const SizedBox.shrink();
  }

  String _getUserInitials(String? fullName) {
    if (fullName == null || fullName.trim().isEmpty) return 'U';
    final parts = fullName.trim().split(RegExp(r'\s+'));
    if (parts.length >= 2) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    }
    return parts[0][0].toUpperCase();
  }

  void _toggleTheme() {
    ref.read(themeModeProvider.notifier).toggleTheme(context);
  }

  void _showMobileWorkspaceSheet(BuildContext context) {
    if (SingleTenantConfig.isLocked) return;
    final state = ref.read(workspaceStateProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    showModalBottomSheet(
      context: context,
      backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 12),
              Container(
                width: 38,
                height: 4,
                decoration: BoxDecoration(
                  color: isDark ? AppColors.gray700 : AppColors.gray300,
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'ws.switch_title'.tr(ref, fallback: 'Switch Tenant Workspace'),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              ...state.enrolledWorkspaces.map((ws) {
                final isCurrent = ws.tenantKey == state.activeWorkspace?.tenantKey;
                return ListTile(
                  leading: TenantAvatar(
                    iconUrl: ws.iconUrl,
                    logoUrl: ws.logoUrl,
                    name: ws.displayName,
                    tenantKey: ws.tenantKey,
                    size: 36,
                  ),
                  title: Text(ws.displayName, style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text(
                    'profile.active_workspace'.tr(ref, fallback: 'Organization Workspace'),
                    style: const TextStyle(fontSize: 12),
                  ),
                  trailing: isCurrent
                      ? const Icon(Icons.check_circle_rounded, color: AppColors.primary)
                      : null,
                  onTap: () {
                    Navigator.of(context).pop();
                    if (isCurrent) return;
                    showWorkspaceSwitchDialog(context, ws);
                  },
                );
              }),
              const SizedBox(height: 12),
            ],
          ),
        );
      },
    );
  }

  // =========================================================================
  // TOP BAR INTERACTION MODALS & PRESENCE INDICATORS
  // =========================================================================

  /// Live presence indicator pill reflecting network connectivity state.
  Widget _buildOnlineOfflineStatusPill(bool isDark, bool isOnline) {
    final bg = isOnline
        ? const Color(0xFF22C55E).withValues(alpha: 0.12)
        : const Color(0xFFEF4444).withValues(alpha: 0.12);
    final border = isOnline
        ? const Color(0xFF22C55E).withValues(alpha: 0.3)
        : const Color(0xFFEF4444).withValues(alpha: 0.3);
    final fg = isOnline ? const Color(0xFF16A34A) : const Color(0xFFDC2626);

    return Tooltip(
      message: isOnline
          ? 'shell.net_online_tooltip'.tr(ref, fallback: 'Network Online â€¢ Real-Time Connected')
          : 'shell.net_offline_tooltip'.tr(ref, fallback: 'Network Offline â€¢ Showing Cached Workspace Data'),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: fg,
              ),
            ),
            const SizedBox(width: 6),
            Text(
              isOnline ? 'badge.online'.tr(ref, fallback: 'Online') : 'badge.offline'.tr(ref, fallback: 'Offline'),
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: fg,
                letterSpacing: 0.2,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Builds the desktop top-bar console mode switcher allowing administrators to toggle
  /// between the full Administration Console and their Personal Workspace Hub.
  Widget _buildDesktopConsoleModeSwitcher(
    bool isDark,
    bool isAdministration, {
    bool isCompact = false,
  }) {
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFCBD5E1);
    final bg = isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9);
    final activeBg = AppColors.primary;
    final inactiveTextColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);

    return Container(
      height: 36,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Administration Console Tab
          Tooltip(
            message: 'shell.admin_console_tooltip'.tr(ref, fallback: 'Administration Console (User Management, Roles & Settings)'),
            child: InkWell(
              onTap: () {
                if (!isAdministration) {
                  ref.read(workspaceStateProvider.notifier).switchConsoleMode('administration');
                  _navigateToTab(0, clearHistory: true);
                }
              },
              borderRadius: BorderRadius.circular(6),
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: isCompact ? 8 : 12, vertical: 4),
                decoration: BoxDecoration(
                  color: isAdministration ? activeBg : Colors.transparent,
                  borderRadius: BorderRadius.circular(6),
                  boxShadow: isAdministration
                      ? [
                          BoxShadow(
                            color: AppColors.primary.withValues(alpha: 0.25),
                            blurRadius: 4,
                            offset: const Offset(0, 1),
                          )
                        ]
                      : null,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.admin_panel_settings_rounded,
                      size: 15,
                      color: isAdministration ? Colors.white : inactiveTextColor,
                    ),
                    if (!isCompact) ...[
                      const SizedBox(width: 6),
                      Text(
                        'shell.admin_console_tab'.tr(ref, fallback: 'Admin Console'),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: isAdministration ? FontWeight.w700 : FontWeight.w500,
                          color: isAdministration ? Colors.white : inactiveTextColor,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(width: 2),
          // Personal Workspace Hub Tab
          Tooltip(
            message: 'shell.personal_hub_tooltip'.tr(ref, fallback: 'Personal Workspace Hub (My Profile, Security & Personal Credentials)'),
            child: InkWell(
              onTap: () {
                if (isAdministration) {
                  ref.read(workspaceStateProvider.notifier).switchConsoleMode('workspace');
                  _navigateToTab(0, clearHistory: true);
                }
              },
              borderRadius: BorderRadius.circular(6),
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: isCompact ? 8 : 12, vertical: 4),
                decoration: BoxDecoration(
                  color: !isAdministration ? activeBg : Colors.transparent,
                  borderRadius: BorderRadius.circular(6),
                  boxShadow: !isAdministration
                      ? [
                          BoxShadow(
                            color: AppColors.primary.withValues(alpha: 0.25),
                            blurRadius: 4,
                            offset: const Offset(0, 1),
                          )
                        ]
                      : null,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.person_rounded,
                      size: 15,
                      color: !isAdministration ? Colors.white : inactiveTextColor,
                    ),
                    if (!isCompact) ...[
                      const SizedBox(width: 6),
                      Text(
                        'shell.personal_hub_tab'.tr(ref, fallback: 'Personal Hub'),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: !isAdministration ? FontWeight.w700 : FontWeight.w500,
                          color: !isAdministration ? Colors.white : inactiveTextColor,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Displays the interactive Calendar & Schedules modal dialog.
  void _showCalendarDialog(BuildContext context, bool isDark) {
    final dialogBg = isDark ? AppColors.surfaceDark : Colors.white;
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);

    final now = DateTime.now();
    final dateStr = '${_monthName(now.month)} ${now.day}, ${now.year}';

    showDialog(
      context: context,
      builder: (dialogCtx) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        backgroundColor: dialogBg,
        child: Container(
          width: 520,
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.calendar_today_rounded,
                      color: AppColors.primary,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Calendar & Schedules',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: textColor,
                          ),
                        ),
                        Text(
                          'Workspace Operations â€¢ $dateStr',
                          style: TextStyle(fontSize: 12, color: subColor),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.close_rounded, color: subColor),
                    onPressed: () => Navigator.of(dialogCtx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Text(
                'UPCOMING WORKSPACE SCHEDULES',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                  color: subColor,
                ),
              ),
              const SizedBox(height: 12),
              _buildCalendarEventItem(
                isDark,
                title: 'Daily Telemetry & Membership Sync',
                time: '08:00 AM UTC â€¢ Automated',
                category: 'HEALTH',
                categoryColor: const Color(0xFF16A34A),
              ),
              const SizedBox(height: 8),
              _buildCalendarEventItem(
                isDark,
                title: 'CMS Page Cache & Asset Purge',
                time: '12:00 PM UTC â€¢ Scheduled',
                category: 'CMS',
                categoryColor: const Color(0xFF0284C7),
              ),
              const SizedBox(height: 8),
              _buildCalendarEventItem(
                isDark,
                title: 'Tenant Security & Access Audit Review',
                time: 'Tomorrow, 09:30 AM â€¢ Operations',
                category: 'SECURITY',
                categoryColor: const Color(0xFFF59E0B),
              ),
              const SizedBox(height: 24),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  OutlinedButton(
                    onPressed: () => Navigator.of(dialogCtx).pop(),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: borderColor),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('Close'),
                  ),
                  const SizedBox(width: 10),
                  ElevatedButton.icon(
                    onPressed: () {
                      Navigator.of(dialogCtx).pop();
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Opening Follow-Up scheduler...')),
                      );
                    },
                    icon: const Icon(Icons.add_rounded, size: 16, color: Colors.white),
                    label: const Text(
                      'New Event',
                      style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Displays the Help & Knowledge Base modal dialog.
  void _showHelpSupportDialog(BuildContext context, bool isDark) {
    final dialogBg = isDark ? AppColors.surfaceDark : Colors.white;
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);

    showDialog(
      context: context,
      builder: (dialogCtx) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        backgroundColor: dialogBg,
        child: Container(
          width: 540,
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.help_outline_rounded,
                      color: AppColors.primary,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Help & Knowledge Base',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: textColor,
                          ),
                        ),
                        Text(
                          'Business Command Center Documentation',
                          style: TextStyle(fontSize: 12, color: subColor),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.close_rounded, color: subColor),
                    onPressed: () => Navigator.of(dialogCtx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: borderColor),
                ),
                child: Row(
                  children: [
                    Icon(Icons.search_rounded, size: 18, color: subColor),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Search documentation, guides, and FAQs...',
                        style: TextStyle(fontSize: 13, color: subColor),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'QUICK GUIDANCE & WORKFLOWS',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                  color: subColor,
                ),
              ),
              const SizedBox(height: 10),
              _buildHelpTopicTile(
                isDark,
                icon: Icons.dashboard_outlined,
                title: 'Console Dashboard Telemetry',
                description: 'Understand live counters, health metrics, and audit log activities.',
              ),
              const SizedBox(height: 6),
              _buildHelpTopicTile(
                isDark,
                icon: Icons.layers_outlined,
                title: 'Dynamic Web Page & Hero Customizer',
                description: 'Build sections, configure brand tokens, and publish HTML templates.',
              ),
              const SizedBox(height: 6),
              _buildHelpTopicTile(
                isDark,
                icon: Icons.domain_rounded,
                title: 'Multi-Tenant Workspace & Domains',
                description: 'Manage custom domains, workspace partitions, and tenant vaults.',
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      'Need assistance? Contact your workspace administrator',
                      style: TextStyle(fontSize: 11, color: subColor),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(width: 12),
                  ElevatedButton(
                    onPressed: () => Navigator.of(dialogCtx).pop(),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('Done', style: TextStyle(color: Colors.white)),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Displays the user profile, role credentials, and presence details modal dialog.
  void _showUserProfileDialog(BuildContext context, bool isDark, Workspace? activeWs) {
    final dialogBg = isDark ? AppColors.surfaceDark : Colors.white;
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);
    final connStatus = ref.read(connectivityStatusProvider);
    final isOnline = connStatus == ConnectivityStatus.online;
    final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
    final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');

    showDialog(
      context: context,
      builder: (dialogCtx) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        backgroundColor: dialogBg,
        child: Container(
          width: 420,
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          color: AppColors.primary,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          _getUserInitials(activeWs?.userFullName),
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 18,
                          ),
                        ),
                      ),
                      Positioned(
                        right: 0,
                        bottom: 0,
                        child: Container(
                          width: 14,
                          height: 14,
                          decoration: BoxDecoration(
                            color: isOnline ? const Color(0xFF22C55E) : const Color(0xFFEF4444),
                            shape: BoxShape.circle,
                            border: Border.all(color: dialogBg, width: 2),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          activeWs?.userFullName ?? 'Workspace Member',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: textColor,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: AppColors.primary.withValues(alpha: 0.15),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                _getUserRoleBadge(activeWs),
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.primary,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              isOnline ? 'badge.online'.tr(ref, fallback: 'Online') : 'badge.offline'.tr(ref, fallback: 'Offline Mode'),
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: isOnline ? const Color(0xFF16A34A) : const Color(0xFFDC2626),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.close_rounded, color: subColor),
                    onPressed: () => Navigator.of(dialogCtx).pop(),
                  ),
                ],
              ),
              if (canAccessAdmin) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: borderColor),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: InkWell(
                          onTap: () {
                            Navigator.of(dialogCtx).pop();
                            if (!isAdministration) {
                              ref.read(workspaceStateProvider.notifier).switchConsoleMode('administration');
                              _navigateToTab(0, clearHistory: true);
                            }
                          },
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            decoration: BoxDecoration(
                              color: isAdministration ? AppColors.primary : Colors.transparent,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            alignment: Alignment.center,
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  Icons.admin_panel_settings_rounded,
                                  size: 16,
                                  color: isAdministration ? Colors.white : subColor,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  'Admin Console',
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: isAdministration ? FontWeight.w700 : FontWeight.w600,
                                    color: isAdministration ? Colors.white : textColor,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      Expanded(
                        child: InkWell(
                          onTap: () {
                            Navigator.of(dialogCtx).pop();
                            if (isAdministration) {
                              ref.read(workspaceStateProvider.notifier).switchConsoleMode('workspace');
                              _navigateToTab(0, clearHistory: true);
                            }
                          },
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            decoration: BoxDecoration(
                              color: !isAdministration ? AppColors.primary : Colors.transparent,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            alignment: Alignment.center,
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  Icons.person_rounded,
                                  size: 16,
                                  color: !isAdministration ? Colors.white : subColor,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  'Personal Hub',
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: !isAdministration ? FontWeight.w700 : FontWeight.w600,
                                    color: !isAdministration ? Colors.white : textColor,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 20),
              Divider(color: borderColor, height: 1),
              const SizedBox(height: 16),
              _buildProfileDetailRow(
                isDark,
                icon: Icons.business_rounded,
                label: 'shell.active_workspace'.tr(ref, fallback: 'Active Workspace'),
                value: activeWs?.displayName ?? 'Business Command Center',
              ),
              const SizedBox(height: 10),
              _buildProfileDetailRow(
                isDark,
                icon: Icons.language_rounded,
                label: 'nav.custom_domain'.tr(ref, fallback: 'Primary Domain'),
                value: activeWs?.primaryDomain ?? 'mb-cocacola.localhost:4200',
              ),
              const SizedBox(height: 10),
              _buildProfileDetailRow(
                isDark,
                icon: Icons.wifi_rounded,
                label: 'shell.network_status'.tr(ref, fallback: 'Network Status'),
                value: isOnline
                    ? 'shell.net_online_tooltip'.tr(ref, fallback: 'Online â€¢ Real-Time Connected')
                    : 'shell.net_offline_tooltip'.tr(ref, fallback: 'Offline â€¢ Local Cache Active'),
                valueColor: isOnline ? const Color(0xFF16A34A) : const Color(0xFFDC2626),
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(dialogCtx).pop();
                    _showPrivilegesDialog(context, isDark, activeWs);
                  },
                  icon: const Icon(Icons.verified_user_outlined, size: 16, color: AppColors.primary),
                  label: Text(
                    'rbac.view_privileges'.tr(ref, fallback: 'View Privileges & Access'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primary,
                    ),
                  ),
                  style: OutlinedButton.styleFrom(
                    side: const BorderSide(color: AppColors.primary),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  if (!SingleTenantConfig.isLocked) ...[
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          Navigator.of(dialogCtx).pop();
                          _showMobileWorkspaceSheet(context);
                        },
                        icon: const Icon(Icons.swap_horiz_rounded, size: 16),
                        label: Text('ws.switch_title'.tr(ref, fallback: 'Switch Tenant')),
                        style: OutlinedButton.styleFrom(
                          side: BorderSide(color: borderColor),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                          padding: const EdgeInsets.symmetric(vertical: 12),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: () {
                        Navigator.of(dialogCtx).pop();
                        _handleSignOut(activeWs);
                      },
                      icon: const Icon(Icons.logout_rounded, size: 16, color: Colors.white),
                      label: Text('shell.sign_out'.tr(ref, fallback: 'Sign Out'), style: const TextStyle(color: Colors.white)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFFEF4444),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCalendarEventItem(
    bool isDark, {
    required String title,
    required String time,
    required String category,
    required Color categoryColor,
  }) {
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);
    final cardBg = isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC);
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(
              color: categoryColor.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(4),
            ),
            child: Text(
              category,
              style: TextStyle(
                fontSize: 9,
                fontWeight: FontWeight.w800,
                color: categoryColor,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: textColor,
                  ),
                ),
                Text(time, style: TextStyle(fontSize: 11, color: subColor)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHelpTopicTile(
    bool isDark, {
    required IconData icon,
    required String title,
    required String description,
  }) {
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);
    final cardBg = isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC);
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: AppColors.primary),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: textColor,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  description,
                  style: TextStyle(fontSize: 11, color: subColor),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfileDetailRow(
    bool isDark, {
    required IconData icon,
    required String label,
    required String value,
    Color? valueColor,
  }) {
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);

    return Row(
      children: [
        Icon(icon, size: 16, color: subColor),
        const SizedBox(width: 10),
        Text(
          label,
          style: TextStyle(fontSize: 12, color: subColor),
        ),
        const SizedBox(width: 8),
        const Spacer(),
        Flexible(
          child: Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: valueColor ?? textColor,
            ),
          ),
        ),
      ],
    );
  }

  String _monthName(int month) {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return months[(month - 1).clamp(0, 11)];
  }

  /// Resolves the user's role badge (SuperAdmin, Administrator, or Member).
  String _getUserRoleBadge(Workspace? activeWs) {
    if (activeWs == null) return 'rbac.role_member'.tr(ref, fallback: 'Member');
    final roles = activeWs.userRoles.map((r) => r.toLowerCase()).toList();
    if (activeWs.isSuperAdmin || roles.contains('superadmin') || roles.contains('systemadministrator')) {
      return 'rbac.role_superadmin'.tr(ref, fallback: 'SuperAdmin');
    }
    if (activeWs.isAdmin || roles.any((r) => ['admin', 'administrator', 'identitymanager', 'cmsmanager', 'storemanager'].contains(r))) {
      return 'rbac.role_admin'.tr(ref, fallback: 'Administrator');
    }
    return 'rbac.role_member'.tr(ref, fallback: 'Member');
  }

  /// Displays the account roles, granted capabilities, and unlocked suites modal dialog or bottom sheet.
  void _showPrivilegesDialog(BuildContext context, bool isDark, Workspace? activeWs) {
    final dialogBg = isDark ? AppColors.surfaceDark : Colors.white;
    final textColor = isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A);
    final subColor = isDark ? AppColors.gray400 : const Color(0xFF64748B);
    final borderColor = isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0);
    final roleBadge = _getUserRoleBadge(activeWs);

    final List<String> roles = activeWs?.userRoles.toList() ?? [];
    if (roles.isEmpty) {
      roles.add(roleBadge);
    }

    final List<String> capabilities = roleBadge == 'SuperAdmin'
        ? [
            'Full System Executive Administration',
            'Identity & RBAC Governance',
            'Security Audit & User Forensics',
            'Emergency 2FA Bypass & Log Analysis',
            'Suite Entitlements & Feature Billing',
            'Remote Session Kill & Revocation',
            'Brand Configuration & Custom Domains',
            'Cross-Platform Parity Management',
          ]
        : roleBadge == 'Administrator'
            ? [
                'User Directory & Invitation Dispatch',
                'Content CMS & Category Publishing',
                'Role Assignment & Membership Control',
                'Broadcast Studio Notifications',
                'Commerce Products & Order Management',
                'Community & Cohort Moderation',
                'Personal Workspace & Collaborative Tools',
                'Audit Log Verification',
              ]
            : [
                'Personal Workspace & Profile',
                'Dynamic CV Biography Portfolio',
                'Encrypted Real-Time Chat Messenger',
                'Community Groups & Cohort Forums',
                'Alumni Directory Access',
                'Personal Order & Purchase History',
                'Two-Factor Authentication Setup',
                'Account Security & Active Session View',
              ];

    final List<Map<String, dynamic>> accessibleSuites = roleBadge == 'SuperAdmin'
        ? [
            {'name': 'Executive Command & Governance', 'icon': Icons.space_dashboard_rounded},
            {'name': 'Suite 01: People & Community', 'icon': Icons.groups_outlined},
            {'name': 'Suite 02: Workforce & Shifts', 'icon': Icons.calendar_month_outlined},
            {'name': 'Suite 03: Reports & Forms', 'icon': Icons.summarize_outlined},
            {'name': 'Suite 04: Events & Ticketing', 'icon': Icons.confirmation_number_outlined},
            {'name': 'Suite 05: Finance & Revenue', 'icon': Icons.account_balance_wallet_outlined},
            {'name': 'Suite 06: Operations & Logistics', 'icon': Icons.storefront_outlined},
            {'name': 'Suite 07: Communication & AI', 'icon': Icons.campaign_outlined},
            {'name': 'Suite 08: Governance & Compliance', 'icon': Icons.folder_zip_outlined},
            {'name': 'Suite 09: Demographics & Census', 'icon': Icons.map_outlined},
            {'name': 'Personal Workspace Hub', 'icon': Icons.person_outline_rounded},
          ]
        : roleBadge == 'Administrator'
            ? [
                {'name': 'Executive Command & Governance', 'icon': Icons.space_dashboard_rounded},
                {'name': 'Suite 01: People & Community', 'icon': Icons.groups_outlined},
                {'name': 'Suite 06: Operations & Logistics', 'icon': Icons.storefront_outlined},
                {'name': 'Suite 07: Communication & AI', 'icon': Icons.campaign_outlined},
                {'name': 'Personal Workspace Hub', 'icon': Icons.person_outline_rounded},
              ]
            : [
                {'name': 'Personal Workspace Hub', 'icon': Icons.person_outline_rounded},
                {'name': 'Community Channels & Groups', 'icon': Icons.groups_outlined},
                {'name': 'Chat Messenger', 'icon': Icons.chat_bubble_outline_rounded},
                {'name': 'Alumni Network', 'icon': Icons.school_outlined},
                {'name': 'My Purchases & Dues', 'icon': Icons.shopping_bag_outlined},
              ];

    Widget buildContent(BuildContext ctx) => SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  Icons.verified_user_rounded,
                  color: AppColors.primary,
                  size: 22,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'rbac.privileges_modal_title'.tr(ref, fallback: 'Account Roles & Security Privileges'),
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: textColor,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${activeWs?.userFullName ?? 'Member'} â€¢ $roleBadge',
                      style: TextStyle(fontSize: 12, color: subColor, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(Icons.close_rounded, color: subColor),
                onPressed: () => Navigator.of(ctx).pop(),
              ),
            ],
          ),
          const SizedBox(height: 18),
          Divider(color: borderColor, height: 1),
          const SizedBox(height: 16),

          // Section 1: Assigned Roles
          Row(
            children: [
              const Icon(Icons.badge_outlined, size: 16, color: AppColors.primary),
              const SizedBox(width: 8),
              Text(
                'rbac.assigned_roles'.tr(ref, fallback: 'Assigned Platform Roles'),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.5,
                  color: textColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: roles.map((role) {
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
                ),
                child: Text(
                  role,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.primary,
                  ),
                ),
              );
            }).toList(),
          ),

          const SizedBox(height: 18),

          // Section 2: Unlocked Capabilities
          Row(
            children: [
              const Icon(Icons.lock_open_rounded, size: 16, color: AppColors.primary),
              const SizedBox(width: 8),
              Text(
                'rbac.unlocked_capabilities'.tr(ref, fallback: 'Granted System Capabilities'),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.5,
                  color: textColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Column(
            children: capabilities.map((cap) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: borderColor),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.check_circle_rounded, size: 16, color: Color(0xFF16A34A)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          cap,
                          style: TextStyle(fontSize: 12, color: textColor),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),

          const SizedBox(height: 18),

          // Section 3: Accessible Suites
          Row(
            children: [
              const Icon(Icons.grid_view_rounded, size: 16, color: AppColors.primary),
              const SizedBox(width: 8),
              Text(
                'rbac.accessible_pages'.tr(ref, fallback: 'Unlocked Suites & Modules'),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.5,
                  color: textColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: accessibleSuites.map((suite) {
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: borderColor),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(suite['icon'] as IconData, size: 14, color: AppColors.primary),
                    const SizedBox(width: 6),
                    Text(
                      suite['name'] as String,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: textColor,
                      ),
                    ),
                  ],
                ),
              );
            }).toList(),
          ),

          const SizedBox(height: 24),
          Align(
            alignment: Alignment.centerRight,
            child: ElevatedButton(
              onPressed: () => Navigator.of(ctx).pop(),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
              ),
              child: const Text('Done', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
            ),
          ),
        ],
      ),
    );

    final isMobile = MediaQuery.of(context).size.width < 600;
    if (isMobile) {
      showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        backgroundColor: dialogBg,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        builder: (sheetCtx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: buildContent(sheetCtx),
          ),
        ),
      );
    } else {
      showDialog(
        context: context,
        builder: (dialogCtx) => Dialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          backgroundColor: dialogBg,
          child: Container(
            width: 520,
            constraints: const BoxConstraints(maxHeight: 640),
            padding: const EdgeInsets.all(24),
            child: buildContent(dialogCtx),
          ),
        ),
      );
    }
  }

  Widget _buildOziAiFloatingButton(bool isDark, {bool isMobile = false}) {
    return _AdjustableFloatingAiIcon(
      isDark: isDark,
      isMobile: isMobile,
      offset: _aiFloatingOffset,
      onPositionChanged: (newOffset) {
        setState(() {
          _aiFloatingOffset = newOffset;
        });
      },
      onTap: () {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('AI Assistant is available in the workspace studio.'),
            duration: Duration(seconds: 2),
          ),
        );
      },
    );
  }

  Widget _buildTopAiAssistantBtn(bool isDark) {
    return Tooltip(
      message: 'btn.ai_assistant'.tr(ref, fallback: 'AI Assistant'),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: () {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('AI Assistant is available in the workspace studio.'),
                duration: Duration(seconds: 2),
              ),
            );
          },
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 4),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1E293B) : const Color(0xFFEFF6FF),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: isDark ? AppColors.outlineDark : const Color(0xFFBFDBFE),
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.auto_awesome, size: 15, color: AppColors.primary),
                const SizedBox(width: 5),
                Text(
                  'btn.ai_assistant'.tr(ref, fallback: 'AI Assistant'),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: isDark ? Colors.white : AppColors.primary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildViolationSlideBanner(bool isDark, ViolationEvent violation, WorkstationWatcherService watcher) {
    final isDirectoryViolation = violation.violationType == 'DIRECTORY_VIOLATION';

    return Material(
      color: Colors.transparent,
      child: Container(
        width: 460,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isDirectoryViolation
              ? (isDark ? const Color(0xFF261D07) : const Color(0xFFFFFBEB))
              : (isDark ? const Color(0xFF1E1010) : const Color(0xFFFEF2F2)),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isDirectoryViolation
                ? const Color(0xFFD97706).withValues(alpha: 0.7)
                : const Color(0xFFEF4444).withValues(alpha: 0.6),
            width: 1.5,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isDark ? 0.4 : 0.12),
              blurRadius: 18,
              offset: const Offset(0, 8),
            ),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: isDirectoryViolation
                        ? const Color(0xFFD97706).withValues(alpha: 0.15)
                        : const Color(0xFFEF4444).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    isDirectoryViolation ? Icons.warning_amber_rounded : Icons.gpp_bad_rounded,
                    size: 18,
                    color: isDirectoryViolation ? const Color(0xFFD97706) : const Color(0xFFEF4444),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        isDirectoryViolation ? 'Directory Boundary Warning' : 'Workplace Policy Restriction',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          color: isDirectoryViolation
                              ? (isDark ? const Color(0xFFFDE68A) : const Color(0xFF92400E))
                              : (isDark ? Colors.white : const Color(0xFF991B1B)),
                        ),
                      ),
                      Text(
                        isDirectoryViolation ? 'File Outside Workspace Directory' : 'Process Intercepted & Closed',
                        style: TextStyle(
                          fontSize: 11,
                          color: isDirectoryViolation
                              ? (isDark ? const Color(0xFFFCD34D) : const Color(0xFFB45309))
                              : (isDark ? const Color(0xFFFCA5A5) : const Color(0xFFDC2626)),
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close, size: 16),
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(),
                  splashRadius: 16,
                  color: isDark ? Colors.white60 : Colors.black54,
                  onPressed: () {
                    setState(() => _activeViolation = null);
                  },
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              isDirectoryViolation
                  ? 'You are trying to access a file outside the workspace directory. Note: This action will be logged as a Directory Violation in the security audit trail.'
                  : '${violation.processName} is not authorized on this workstation during office hours. Non-work software is restricted to preserve business focus.',
              style: TextStyle(
                fontSize: 12,
                color: isDark ? const Color(0xFFE2E8F0) : const Color(0xFF475569),
                height: 1.35,
              ),
            ),
            if (violation.windowTitle.isNotEmpty && violation.windowTitle != violation.processName) ...[
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: isDark ? Colors.black26 : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  isDirectoryViolation
                      ? 'Detected Location: "${violation.windowTitle}"'
                      : 'Window: "${violation.windowTitle}"',
                  style: TextStyle(
                    fontSize: 11,
                    fontStyle: FontStyle.italic,
                    color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
            if (isDirectoryViolation && watcher.approvedDirectory.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                'Approved Workspace: "${watcher.approvedDirectory}"',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w500,
                  color: isDark ? const Color(0xFFCBD5E1) : const Color(0xFF475569),
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => setState(() => _activeViolation = null),
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    foregroundColor: isDark ? Colors.white70 : const Color(0xFF64748B),
                  ),
                  child: const Text('Dismiss', style: TextStyle(fontSize: 12)),
                ),
                const SizedBox(width: 8),
                if (isDirectoryViolation)
                  ElevatedButton.icon(
                    onPressed: () async {
                      setState(() => _activeViolation = null);
                      await watcher.openWorkspaceFolder();
                    },
                    icon: const Icon(Icons.folder_open_rounded, size: 14),
                    label: const Text('Open Workspace Folder', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFD97706),
                      foregroundColor: Colors.white,
                      visualDensity: VisualDensity.compact,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                  )
                else
                  ElevatedButton.icon(
                    onPressed: () {
                      setState(() => _activeViolation = null);
                      final activeWs = ref.read(workspaceStateProvider).activeWorkspace;
                      final canAccessAdmin = activeWs == null || activeWs.canAccessAdminConsole;
                      final isAdministration = canAccessAdmin && (activeWs?.activeConsoleMode != 'workspace');
                      _navigateToTab(isAdministration ? 25 : 7, clearHistory: true);
                    },
                    icon: const Icon(Icons.shield_rounded, size: 14),
                    label: const Text('Request Access', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFEF4444),
                      foregroundColor: Colors.white,
                      visualDensity: VisualDensity.compact,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  /// Inactivity Countdown Warning Overlay (triggers after 3 mins idle, counts down 60s to lockdown)
  Widget _buildInactivityCountdownOverlay(bool isDark, WorkstationWatcherService watcher) {
    final remaining = watcher.idleCountdownSeconds;
    final progress = (remaining / WorkstationWatcherService.idleCountdownDurationSeconds).clamp(0.0, 1.0);

    return Material(
      color: Colors.transparent,
      child: Stack(
        children: [
          BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
            child: Container(
              color: Colors.black.withValues(alpha: 0.78),
            ),
          ),
          Center(
            child: Container(
              width: 480,
              padding: const EdgeInsets.all(32),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1E293B) : Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFFF59E0B), width: 2),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFFF59E0B).withValues(alpha: 0.25),
                    blurRadius: 32,
                    spreadRadius: 4,
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 64,
                    height: 64,
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFFCD34D), width: 2),
                    ),
                    child: const Icon(
                      Icons.hourglass_top_rounded,
                      color: Color(0xFFD97706),
                      size: 32,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Workstation Inactivity Warning',
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      color: isDark ? Colors.white : const Color(0xFF0F172A),
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'No keyboard or mouse activity detected for 3 minutes.\nTo secure corporate data and maintain audit accuracy, this station will lock in:',
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.5,
                      color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 20),

                  // Giant Countdown Display
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFFCA5A5)),
                    ),
                    child: Text(
                      '${remaining}s',
                      style: const TextStyle(
                        fontSize: 38,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFFDC2626),
                        letterSpacing: 1.5,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),

                  // Progress Bar
                  ClipRRect(
                    borderRadius: BorderRadius.circular(6),
                    child: LinearProgressIndicator(
                      value: progress,
                      minHeight: 6,
                      backgroundColor: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
                      valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFFF59E0B)),
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Action Button
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: () => watcher.resumeFromIdleCountdown(),
                      icon: const Icon(Icons.touch_app_rounded, size: 18),
                      label: const Text('I Am Working — Resume Duty'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF16A34A),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        elevation: 0,
                        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Moving your mouse or pressing any key will also dismiss this warning.',
                    style: TextStyle(
                      fontSize: 11,
                      color: isDark ? const Color(0xFF64748B) : const Color(0xFF94A3B8),
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _submitWorkstationPasswordUnlock(
    WorkstationWatcherService watcher,
    Workspace? activeWs,
  ) async {
    final password = _kioskUnlockPinCtrl.text;
    if (password.trim().isEmpty || _isKioskUnlocking) return;

    setState(() {
      _isKioskUnlocking = true;
      _kioskUnlockError = null;
    });

    try {
      final email = (activeWs?.userEmail ?? '').trim();
      bool verified = false;

      if (activeWs != null && email.isNotEmpty) {
        final outcome = await ref.read(workspaceStateProvider.notifier).login(
              email: email,
              password: password,
              targetWorkspace: activeWs,
            );
        verified = outcome.isSuccess || outcome.requiresMfa;
      }

      if (verified) {
        await watcher.unlockStationAfterPasswordVerified();
        if (mounted) {
          setState(() {
            _isKioskUnlocking = false;
            _kioskUnlockError = null;
            _kioskUnlockPinCtrl.clear();
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _isKioskUnlocking = false;
            _kioskUnlockError = 'Incorrect password. Please enter your account password.';
          });
        }
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _isKioskUnlocking = false;
          _kioskUnlockError = 'Incorrect password. Please try again.';
        });
      }
    }
  }

  Widget _buildWorkstationKioskLockOverlay(
    bool isDark,
    WorkstationWatcherService watcher,
    Workspace? activeWs,
  ) {
    final userName = (activeWs?.userFullName?.trim().isNotEmpty == true)
        ? activeWs!.userFullName!
        : 'Workspace Member';
    final userEmail = activeWs?.userEmail?.trim() ?? '';

    return Material(
      color: Colors.transparent,
      child: Stack(
        children: [
          BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
            child: Container(
              color: const Color(0xFF090D16).withValues(alpha: 0.95),
            ),
          ),
          Center(
            child: Container(
              width: 480,
              padding: const EdgeInsets.all(36),
              decoration: BoxDecoration(
                color: const Color(0xFF111827),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFF334155), width: 1.5),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.45),
                    blurRadius: 36,
                    spreadRadius: 4,
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 72,
                    height: 72,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: AppColors.primary.withValues(alpha: 0.14),
                      border: Border.all(color: AppColors.primary, width: 2),
                    ),
                    child: const Icon(
                      Icons.lock_rounded,
                      size: 36,
                      color: Color(0xFF60A5FA),
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'WORKSTATION LOCKED',
                    style: TextStyle(
                      fontSize: 21,
                      fontWeight: FontWeight.w900,
                      color: Colors.white,
                      letterSpacing: 1.1,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Signed in as $userName${userEmail.isNotEmpty ? " ($userEmail)" : ""}',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFFCBD5E1),
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Enter your account password to unlock and resume your session.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 12.5,
                      color: Color(0xFF94A3B8),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1E293B),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFF334155)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.info_outline_rounded, size: 14, color: Color(0xFFF59E0B)),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            watcher.lockReason != null && watcher.lockReason!.isNotEmpty
                                ? watcher.lockReason!
                                : 'Locked due to workstation inactivity.',
                            style: const TextStyle(fontSize: 12, color: Color(0xFFE2E8F0)),
                            textAlign: TextAlign.center,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 22),
                  if (_kioskUnlockError != null) ...[
                    Text(
                      _kioskUnlockError!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Color(0xFFEF4444),
                        fontSize: 12.5,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: _kioskUnlockPinCtrl,
                    obscureText: _obscureKioskPassword,
                    autofocus: true,
                    onSubmitted: (_) => _submitWorkstationPasswordUnlock(watcher, activeWs),
                    style: const TextStyle(color: Colors.white, fontSize: 14.5),
                    decoration: InputDecoration(
                      hintText: 'Enter your password',
                      hintStyle: const TextStyle(color: Color(0xFF64748B), fontSize: 13.5),
                      prefixIcon: const Icon(Icons.key_rounded, size: 18, color: Color(0xFF94A3B8)),
                      suffixIcon: IconButton(
                        icon: Icon(
                          _obscureKioskPassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                          size: 18,
                          color: const Color(0xFF94A3B8),
                        ),
                        onPressed: () {
                          setState(() {
                            _obscureKioskPassword = !_obscureKioskPassword;
                          });
                        },
                      ),
                      filled: true,
                      fillColor: const Color(0xFF1E293B),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: Color(0xFF334155)),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: Color(0xFF334155)),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: Color(0xFF0050E5), width: 1.8),
                      ),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    height: 44,
                    child: ElevatedButton.icon(
                      onPressed: _isKioskUnlocking
                          ? null
                          : () => _submitWorkstationPasswordUnlock(watcher, activeWs),
                      icon: _isKioskUnlocking
                          ? const SizedBox.shrink()
                          : const Icon(Icons.lock_open_rounded, size: 17),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0050E5),
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      label: _isKioskUnlocking
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                            )
                          : const Text(
                              'Unlock Screen',
                              style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                            ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _isKioskUnlocking
                              ? null
                              : () async {
                                  await ref
                                      .read(workstationShiftProvider.notifier)
                                      .closeFromWork(reason: 'Logged out from locked workstation screen');
                                  await watcher.unlockStationAfterPasswordVerified();
                                  watcher.stopGuarding(
                                    reason: 'Logged out from locked workstation screen (different user)',
                                  );
                                  if (mounted) {
                                    _kioskUnlockPinCtrl.clear();
                                    _kioskUnlockError = null;
                                    await _handleSignOut(activeWs);
                                  }
                                },
                          icon: const Icon(Icons.logout_rounded, size: 15),
                          label: const Text(
                            'Log Out (Switch User)',
                            overflow: TextOverflow.ellipsis,
                          ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFFE2E8F0),
                            side: const BorderSide(color: Color(0xFF475569)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                            textStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _isKioskUnlocking
                              ? null
                              : () async {
                                  await ref
                                      .read(workstationShiftProvider.notifier)
                                      .closeFromWork(reason: 'Workspace app closed from locked screen');
                                  await watcher.unlockStationAfterPasswordVerified();
                                  watcher.stopGuarding(
                                    reason: 'Workspace app closed from locked workstation screen',
                                  );
                                  if (!kIsWeb && Platform.isWindows) {
                                    exit(0);
                                  }
                                },
                          icon: const Icon(Icons.power_settings_new_rounded, size: 15),
                          label: const Text(
                            'Close Workspace App',
                            overflow: TextOverflow.ellipsis,
                          ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFFFCA5A5),
                            side: const BorderSide(color: Color(0xFF7F1D1D)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                            textStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Station Host: ${Platform.isWindows ? Platform.localHostname : "Workstation"}',
                    style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

}

/// <summary>
/// Adjustable floating AI Assistant icon button.
/// Sleek, circular 46x46 floating button with Royal Blue gradient and animated sparkle icon.
/// Supports smooth dragging to any position across the viewport so it never obstructs table actions or page content.
/// Clamped within screen bounds.
/// </summary>
class _AdjustableFloatingAiIcon extends StatefulWidget {
  final bool isDark;
  final bool isMobile;
  final Offset? offset;
  final ValueChanged<Offset> onPositionChanged;
  final VoidCallback onTap;

  const _AdjustableFloatingAiIcon({
    required this.isDark,
    required this.isMobile,
    required this.offset,
    required this.onPositionChanged,
    required this.onTap,
  });

  @override
  State<_AdjustableFloatingAiIcon> createState() => _AdjustableFloatingAiIconState();
}

class _AdjustableFloatingAiIconState extends State<_AdjustableFloatingAiIcon>
    with SingleTickerProviderStateMixin {
  late AnimationController _pulseController;
  late Animation<double> _pulseScale;
  late Animation<double> _pulseOpacity;
  bool _isDragging = false;
  Offset _dragCumulative = Offset.zero;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2200),
    )..repeat();

    _pulseScale = Tween<double>(begin: 1.0, end: 1.35).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeOutCubic),
    );

    _pulseOpacity = Tween<double>(begin: 0.55, end: 0.0).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeOutCubic),
    );
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const double iconButtonSize = 46.0;

    return MouseRegion(
      cursor: _isDragging ? SystemMouseCursors.grabbing : SystemMouseCursors.grab,
      child: GestureDetector(
        onPanStart: (details) {
          _isDragging = false;
          _dragCumulative = Offset.zero;
        },
        onPanUpdate: (details) {
          _dragCumulative += details.delta;
          if (_dragCumulative.distance > 4.0) {
            _isDragging = true;
          }
          final screenSize = MediaQuery.of(context).size;
          final current = widget.offset ?? Offset(
            screenSize.width - (widget.isMobile ? 14 + iconButtonSize : 24 + iconButtonSize),
            screenSize.height - (widget.isMobile ? 14 + iconButtonSize : 24 + iconButtonSize),
          );
          final double newX = (current.dx + details.delta.dx).clamp(
            8.0,
            screenSize.width - iconButtonSize - 8.0,
          );
          final double newY = (current.dy + details.delta.dy).clamp(
            45.0,
            screenSize.height - iconButtonSize - 8.0,
          );
          widget.onPositionChanged(Offset(newX, newY));
        },
        onPanEnd: (_) {
          Future.delayed(const Duration(milliseconds: 80), () {
            if (mounted) {
              setState(() {
                _isDragging = false;
              });
            }
          });
        },
        onTap: () {
          if (!_isDragging) {
            widget.onTap();
          }
        },
        child: Tooltip(
          message: 'AI Assistant (Drag to reposition)',
          child: SizedBox(
            width: iconButtonSize + 12,
            height: iconButtonSize + 12,
            child: Stack(
              alignment: Alignment.center,
              children: [
                // Subtle pulse ring when stationary
                if (!_isDragging)
                  AnimatedBuilder(
                    animation: _pulseController,
                    builder: (context, _) {
                      return Container(
                        width: iconButtonSize * _pulseScale.value,
                        height: iconButtonSize * _pulseScale.value,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: const Color(0xFF0050E5).withValues(
                              alpha: _pulseOpacity.value,
                            ),
                            width: 1.5,
                          ),
                        ),
                      );
                    },
                  ),

                // Main Floating AI Icon Button
                AnimatedScale(
                  scale: _isDragging ? 1.08 : 1.0,
                  duration: const Duration(milliseconds: 150),
                  child: Container(
                    width: iconButtonSize,
                    height: iconButtonSize,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: const LinearGradient(
                        colors: [
                          Color(0xFF0050E5),
                          Color(0xFF1D4ED8),
                        ],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: const Color(0xFF0050E5).withValues(
                            alpha: _isDragging ? 0.55 : 0.35,
                          ),
                          blurRadius: _isDragging ? 12 : 8,
                          offset: Offset(0, _isDragging ? 6 : 3),
                        ),
                      ],
                      border: Border.all(
                        color: Colors.white.withValues(alpha: 0.35),
                        width: 1.5,
                      ),
                    ),
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        const Icon(
                          Icons.auto_awesome,
                          color: Colors.white,
                          size: 22,
                        ),
                        // Tiny move indicator dot badge in corner
                        Positioned(
                          right: 5,
                          bottom: 5,
                          child: Container(
                            width: 5,
                            height: 5,
                            decoration: const BoxDecoration(
                              shape: BoxShape.circle,
                              color: Color(0xFF38BDF8),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
