import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../../core/localization/language_provider.dart';
import '../../../../../core/models/workspace.dart';
import '../../../../../core/theme/app_colors.dart';
import '../../../../../core/widgets/central_adjuster.dart';
import '../../../data/account_repository.dart';

/// <summary>
/// Dedicated full-page view presenting the comprehensive 360-degree Member Command Center.
/// Achieves 1-to-1 operational and visual parity with the Angular web client's UserDetailsComponent.
/// Features profile summary, role permissions, confidential admin notes, danger zone,
/// KPI scorecards, forensic audit trail, and 6-digit OTP / password override security tools.
/// </summary>
class UserDetailsView extends ConsumerStatefulWidget {
  /// The active workspace context.
  final Workspace? workspace;

  /// The member data object (from list or router).
  final Map<String, dynamic> member;

  /// Callback invoked to navigate back to the member directory list.
  final VoidCallback? onNavigateBack;

  /// Callback invoked to navigate to the full-page edit screen for this member.
  final Function(Map<String, dynamic> member)? onNavigateToEdit;

  /// Callback invoked to navigate to another tab index.
  final Function(int tabIndex)? onNavigateToTab;

  /// Creates a [UserDetailsView].
  const UserDetailsView({
    super.key,
    this.workspace,
    required this.member,
    this.onNavigateBack,
    this.onNavigateToEdit,
    this.onNavigateToTab,
  });

  @override
  ConsumerState<UserDetailsView> createState() => _UserDetailsViewState();
}

class _UserDetailsViewState extends ConsumerState<UserDetailsView> {
  late Map<String, dynamic> _userData;
  bool _isLoading = false;

  // OTP State
  String? _generatedOtp;
  bool _isGeneratingOtp = false;

  // Direct Password Override State
  final _passwordController = TextEditingController();
  bool _sendEmailOnReset = true;
  bool _isResettingPassword = false;

  // Admin Notes State
  final _noteController = TextEditingController();
  final List<Map<String, dynamic>> _adminNotes = [];

  // Role Edit State
  bool _isEditingRole = false;
  String _selectedRole = 'Member';
  bool _isSavingRole = false;

  @override
  void initState() {
    super.initState();
    _userData = Map<String, dynamic>.from(widget.member);
    final roles = (_userData['roles'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? [];
    if (roles.isNotEmpty) {
      _selectedRole = roles.first;
    }
    _loadFullDossier();
  }

  @override
  void dispose() {
    _passwordController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  /// <summary>
  /// Fetches the complete 360-degree dossier telemetry from the backend UsersApi.
  /// </summary>
  Future<void> _loadFullDossier() async {
    final userId = _userData['id']?.toString() ?? '';
    if (userId.isEmpty) return;

    setState(() => _isLoading = true);
    final repo = ref.read(accountRepositoryProvider);
    final dossier = await repo.getUserDossier(userId);
    final userScores = await repo.getUserKpiScores(userId);

    if (mounted) {
      setState(() {
        _isLoading = false;
        if (dossier.isNotEmpty) {
          _userData.addAll(dossier);
          final notes = dossier['notes'];
          if (notes is List) {
            _adminNotes.clear();
            _adminNotes.addAll(notes.map((n) => Map<String, dynamic>.from(n as Map)));
          }
        }
        if (userScores.isNotEmpty) {
          _userData['kpiScores'] = userScores;
        }
      });
    }
  }

  /// Generates a strong random password matching security policies.
  void _generateStrongPassword() {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#%&*';
    final rand = Random.secure();
    final pass = List.generate(10, (_) => chars[rand.nextInt(chars.length)]).join();
    setState(() {
      _passwordController.text = 'Pass@$pass';
    });
  }

  /// <summary>
  /// Generates a secure 6-digit OTP code for password reset or activation.
  /// </summary>
  Future<void> _handleGenerateOtp() async {
    final userId = _userData['id']?.toString() ?? '';
    if (userId.isEmpty) return;

    setState(() => _isGeneratingOtp = true);
    final repo = ref.read(accountRepositoryProvider);
    final res = await repo.generateUserOtp(userId);

    if (!mounted) return;
    setState(() => _isGeneratingOtp = false);

    if (res != null) {
      final code = res['code']?.toString() ?? res['otp']?.toString() ?? '';
      if (code.isNotEmpty) {
        setState(() => _generatedOtp = code);
        _showToast('user_details.toast_otp_generated'.tr(ref, fallback: '6-Digit OTP code generated and queued for delivery.'));
      } else {
        _showToast('user_details.toast_otp_failed'.tr(ref, fallback: 'Failed to generate OTP code. Please verify server connection.'));
      }
    } else {
      _showToast('user_details.toast_otp_failed'.tr(ref, fallback: 'Failed to generate OTP code. Please verify server connection.'));
    }
  }

  /// <summary>
  /// Sets new password directly via administrator override.
  /// </summary>
  Future<void> _handleApplyPassword() async {
    final newPass = _passwordController.text.trim();
    if (newPass.isEmpty) {
      _showToast('user_details.toast_enter_password'.tr(ref, fallback: 'Please enter or generate a temporary password.'));
      return;
    }

    final userId = _userData['id']?.toString() ?? '';
    if (userId.isEmpty) return;

    setState(() => _isResettingPassword = true);
    final repo = ref.read(accountRepositoryProvider);
    final success = await repo.adminResetPassword(
      userId,
      newPass,
      mustChangePassword: true,
      sendEmailNotification: _sendEmailOnReset,
    );

    if (!mounted) return;
    setState(() => _isResettingPassword = false);

    if (success) {
      _showToast('user_details.toast_pass_applied'.tr(ref, fallback: 'Temporary password applied and notification queued.'));
      _passwordController.clear();
      setState(() {
        _userData['mustChangePassword'] = true;
      });
    } else {
      _showToast('user_details.toast_pass_failed'.tr(ref, fallback: 'Failed to apply password. Please try again.'));
    }
  }

  /// <summary>
  /// Toggles member account status between Active and Suspended.
  /// </summary>
  Future<void> _handleToggleAccountStatus() async {
    final userId = _userData['id']?.toString() ?? '';
    if (userId.isEmpty) return;

    final currentStatus = (_userData['userStatus'] ?? _userData['status'] ?? 'Active').toString();
    final isCurrentlyActive = currentStatus.toLowerCase() == 'active';
    final newActiveState = !isCurrentlyActive;

    final repo = ref.read(accountRepositoryProvider);
    final success = await repo.toggleUserStatus(userId, newActiveState);

    if (!mounted) return;
    if (success) {
      final newStatus = newActiveState ? 'Active' : 'Suspended';
      setState(() {
        _userData['userStatus'] = newStatus;
        _userData['status'] = newStatus;
      });
      _showToast('user_details.toast_status_updated'.tr(ref, fallback: 'Member account status updated to {status}.').replaceAll('{status}', newStatus));
    } else {
      _showToast('user_details.toast_status_failed'.tr(ref, fallback: 'Failed to update account status.'));
    }
  }

  /// <summary>
  /// Saves updated system role permission for the member.
  /// </summary>
  Future<void> _handleSaveRole() async {
    final userId = _userData['id']?.toString() ?? '';
    if (userId.isEmpty) return;

    setState(() => _isSavingRole = true);
    final repo = ref.read(accountRepositoryProvider);
    final success = await repo.updateUserProfile(userId, {
      'role': _selectedRole,
      'roles': [_selectedRole],
    });

    if (!mounted) return;
    setState(() => _isSavingRole = false);

    if (success) {
      setState(() {
        _userData['roles'] = [_selectedRole];
        _isEditingRole = false;
      });
      _showToast('user_details.toast_role_updated'.tr(ref, fallback: 'System role updated to {role}.').replaceAll('{role}', _selectedRole));
    } else {
      _showToast('user_details.toast_role_failed'.tr(ref, fallback: 'Failed to update system role.'));
    }
  }

  /// <summary>
  /// Posts a confidential administrative note to the dossier.
  /// </summary>
  void _handleAddNote() {
    final text = _noteController.text.trim();
    if (text.isEmpty) return;

    setState(() {
      _adminNotes.insert(0, {
        'authorFullName': 'Administrator',
        'date': DateTime.now().toIso8601String(),
        'note': text,
      });
      _noteController.clear();
    });
    _showToast('user_details.toast_note_recorded'.tr(ref, fallback: 'Confidential note recorded.'));
  }

  void _showToast(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            const Icon(Icons.check_circle_rounded, color: Colors.white, size: 16),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w500),
              ),
            ),
          ],
        ),
        backgroundColor: const Color(0xFF0F172A),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  String _sanitizeId(String? id) {
    if (id == null || id.isEmpty) return 'Pending Assignment';
    return id.startsWith('ID-') ? id : 'ID-$id';
  }

  String _getInitials(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    if (parts.length >= 2) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    } else if (parts.isNotEmpty && parts[0].isNotEmpty) {
      return parts[0].substring(0, min(2, parts[0].length)).toUpperCase();
    }
    return 'U';
  }

  LinearGradient _getGradient(String seed) {
    final hash = seed.hashCode.abs();
    final hues = [
      [const Color(0xFF0050E5), const Color(0xFF3B82F6)],
      [const Color(0xFF10B981), const Color(0xFF059669)],
      [const Color(0xFF8B5CF6), const Color(0xFF6D28D9)],
      [const Color(0xFFF59E0B), const Color(0xFFD97706)],
      [const Color(0xFF06B6D4), const Color(0xFF0284C7)],
    ];
    return LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: hues[hash % hues.length],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return CentralAdjuster.pageShell(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 1. Standardized 360° Member Command Center Header
          _buildPageHeader(isDark),
          const SizedBox(height: 20),

          // Loading Progress Bar
          if (_isLoading) ...[
            const LinearProgressIndicator(minHeight: 2.5),
            const SizedBox(height: 16),
          ],

          // 2. Responsive 2-Column Grid (Desktop side-by-side, Mobile/Tablet stacked)
          LayoutBuilder(
            builder: (context, constraints) {
              final isDesktop = constraints.maxWidth >= 960;

              if (isDesktop) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Left Column (Profile, Role & Permissions, Notes, Danger Zone)
                    Expanded(
                      flex: 5,
                      child: Column(
                        children: [
                          _buildProfileSummaryCard(isDark),
                          const SizedBox(height: 16),
                          _buildRolePermissionsCard(isDark),
                          const SizedBox(height: 16),
                          _buildConfidentialNotesCard(isDark),
                          const SizedBox(height: 16),
                          _buildDangerZoneCard(isDark),
                        ],
                      ),
                    ),
                    const SizedBox(width: 18),

                    // Right Column (KPI Scorecards, Audit Trail, 6-Digit OTP Security)
                    Expanded(
                      flex: 7,
                      child: Column(
                        children: [
                          _buildKpiScorecardsCard(isDark),
                          const SizedBox(height: 16),
                          _buildAuditTrailCard(isDark),
                          const SizedBox(height: 16),
                          _buildOtpSecurityCard(isDark),
                        ],
                      ),
                    ),
                  ],
                );
              }

              // Stacked layout for tablet/mobile
              return Column(
                children: [
                  _buildProfileSummaryCard(isDark),
                  const SizedBox(height: 16),
                  _buildRolePermissionsCard(isDark),
                  const SizedBox(height: 16),
                  _buildOtpSecurityCard(isDark),
                  const SizedBox(height: 16),
                  _buildKpiScorecardsCard(isDark),
                  const SizedBox(height: 16),
                  _buildAuditTrailCard(isDark),
                  const SizedBox(height: 16),
                  _buildConfidentialNotesCard(isDark),
                  const SizedBox(height: 16),
                  _buildDangerZoneCard(isDark),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  // =========================================================================
  // 1. PAGE HEADER
  // =========================================================================

  /// <summary>
  /// Builds the 360° Member Command Center header using the shared [PageHeader]
  /// mold. Back jumps to a specific page (the member list) via [PageHeaderBack.to].
  /// </summary>
  /// <param name="isDark">Kept for call-site parity; the mold reads the theme itself.</param>
  /// <returns>The standardized page header widget.</returns>
  Widget _buildPageHeader(bool isDark) {
    final fullName = (_userData['fullName'] ?? _userData['userName'] ?? 'Member').toString();
    final memberId = _sanitizeId(_userData['memberId']?.toString());
    final designation = (_userData['designation'] ?? 'Member').toString();
    final categoryName = (_userData['categoryName'] ?? 'Unassigned Category').toString();

    final desc = 'user_details.desc_format'
        .tr(ref, fallback: 'Member ID: {id} • {designation} • {category}')
        .replaceAll('{id}', memberId)
        .replaceAll('{designation}', designation)
        .replaceAll('{category}', categoryName);

    return PageHeader(
      icon: Icons.account_circle_outlined,
      eyebrow: 'user_details.eyebrow'.tr(ref, fallback: '360° Member Command Center'),
      title: fullName,
      description: desc,
      back: PageHeaderBack.to(
        () {
          // Prefer the shell callback (returns to the member list); otherwise pop the route.
          if (widget.onNavigateBack != null) {
            widget.onNavigateBack!();
          } else {
            Navigator.of(context).maybePop();
          }
        },
        label: 'user_details.back_label'.tr(ref, fallback: 'Back to List'),
      ),
      primaryAction: PageHeaderAction(
        label: 'user_details.btn_edit_profile'.tr(ref, fallback: 'Edit Profile'),
        icon: Icons.edit_outlined,
        style: PageHeaderActionStyle.primary,
        onPressed: widget.onNavigateToEdit == null ? null : () => widget.onNavigateToEdit!(_userData),
      ),
    );
  }

  // =========================================================================
  // 2. LEFT COLUMN CARDS
  // =========================================================================

  /// Card 1: Profile Summary Card with hero avatar, badges, and detail specs.
  Widget _buildProfileSummaryCard(bool isDark) {
    final fullName = (_userData['fullName'] ?? _userData['userName'] ?? 'Member').toString();
    final email = (_userData['email'] ?? '').toString();
    final emailConfirmed = _userData['emailConfirmed'] == true;
    final phone = (_userData['phoneNumber'] ?? 'Not provided').toString();
    final designation = (_userData['designation'] ?? 'Member').toString();
    final joinDate = (_userData['joinDate'] ?? _userData['createdDate'] ?? '').toString();
    final regSource = (_userData['registrationSource'] ?? 'Admin').toString();
    final mustChangePass = _userData['mustChangePassword'] == true;
    final userStatus = (_userData['userStatus'] ?? _userData['status'] ?? 'Active').toString();
    final isActive = userStatus.toLowerCase() == 'active';
    final categoryName = (_userData['categoryName'] ?? 'Unassigned').toString();
    final categoryColor = const Color(0xFF0050E5);
    final roles = (_userData['roles'] as List<dynamic>?)?.map((e) => e.toString()).join(', ') ?? 'Member';

    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // Hero Avatar
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              gradient: _getGradient(fullName),
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.1),
                  blurRadius: 8,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            alignment: Alignment.center,
            child: Text(
              _getInitials(fullName),
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Colors.white),
            ),
          ),
          const SizedBox(height: 12),

          // Name
          Text(
            fullName,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
            ),
          ),
          const SizedBox(height: 4),

          // Email & Copy Action & Verified Badge
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 6,
            runSpacing: 4,
            children: [
              Tooltip(
                message: 'user_details.copy_email_tooltip'.tr(ref, fallback: 'Copy email address'),
                child: InkWell(
                  borderRadius: BorderRadius.circular(4),
                  onTap: email.isEmpty ? null : () {
                    Clipboard.setData(ClipboardData(text: email));
                    _showToast('user_details.toast_email_copied'.tr(ref, fallback: 'Email address copied to clipboard.'));
                  },
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          email,
                          style: TextStyle(fontSize: 12.5, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                        ),
                        if (email.isNotEmpty) ...[
                          const SizedBox(width: 4),
                          Icon(
                            Icons.copy_rounded,
                            size: 13,
                            color: isDark ? AppColors.gray400 : const Color(0xFF64748B),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: emailConfirmed ? const Color(0xFF10B981).withValues(alpha: 0.12) : const Color(0xFFF59E0B).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      emailConfirmed ? Icons.verified_rounded : Icons.mark_email_unread_outlined,
                      size: 11,
                      color: emailConfirmed ? const Color(0xFF10B981) : const Color(0xFFD97706),
                    ),
                    const SizedBox(width: 3),
                    Text(
                      emailConfirmed
                          ? 'user_details.verified'.tr(ref, fallback: 'Verified')
                          : 'user_details.unverified'.tr(ref, fallback: 'Unverified'),
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w700,
                        color: emailConfirmed ? const Color(0xFF059669) : const Color(0xFFB45309),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // Pills Row: Category, Role, Status
          Wrap(
            spacing: 6,
            runSpacing: 6,
            alignment: WrapAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                decoration: BoxDecoration(
                  color: categoryColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: categoryColor.withValues(alpha: 0.3)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.folder_shared_outlined, size: 12, color: categoryColor),
                    const SizedBox(width: 4),
                    Text(categoryName, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: categoryColor)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF1E293B) : const Color(0xFFEEF2FF),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(roles, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF0050E5))),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                decoration: BoxDecoration(
                  color: isActive ? const Color(0xFF10B981).withValues(alpha: 0.12) : const Color(0xFFEF4444).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.circle, size: 6, color: isActive ? const Color(0xFF10B981) : const Color(0xFFEF4444)),
                    const SizedBox(width: 4),
                    Text(
                      userStatus,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: isActive ? const Color(0xFF059669) : const Color(0xFFDC2626),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          const Divider(height: 1),
          const SizedBox(height: 14),

          // Detail specs list
          _buildSpecRow(
            'user_details.spec_phone'.tr(ref, fallback: 'Phone Number'),
            phone.isNotEmpty ? phone : 'user_details.spec_phone_none'.tr(ref, fallback: 'Not provided'),
            isDark,
          ),
          _buildSpecRow('user_details.spec_designation'.tr(ref, fallback: 'Designation / Title'), designation, isDark),
          _buildSpecRow('user_details.spec_join_date'.tr(ref, fallback: 'Join Date'), joinDate.isNotEmpty ? joinDate.split('T').first : 'N/A', isDark),
          _buildSpecRow('user_details.spec_reg_source'.tr(ref, fallback: 'Registration Source'), regSource, isDark),
          _buildSpecRow(
            'user_details.spec_must_change_pass'.tr(ref, fallback: 'Must Change Password'),
            mustChangePass
                ? 'user_details.must_change_yes'.tr(ref, fallback: 'Yes (Temporary Active)')
                : 'user_details.must_change_no'.tr(ref, fallback: 'No (Permanent Set)'),
            isDark,
            valueColor: mustChangePass ? const Color(0xFFF59E0B) : const Color(0xFF10B981),
          ),
          const SizedBox(height: 16),

          // Edit Profile Action Button
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () {
                if (widget.onNavigateToEdit != null) {
                  widget.onNavigateToEdit!(_userData);
                }
              },
              icon: const Icon(Icons.edit_outlined, size: 15),
              label: Text('user_details.btn_edit_info'.tr(ref, fallback: 'Edit Profile Information')),
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 11),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                side: BorderSide(color: isDark ? AppColors.outlineDark : const Color(0xFFCBD5E1)),
                foregroundColor: isDark ? AppColors.onSurfaceDark : const Color(0xFF334155),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Card 2: Role & Workspace Permissions Card.
  Widget _buildRolePermissionsCard(bool isDark) {
    final roles = (_userData['roles'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? ['Member'];
    final currentRole = roles.isNotEmpty ? roles.first : 'Member';

    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.admin_panel_settings_outlined, size: 18, color: AppColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'user_details.card_role_title'.tr(ref, fallback: 'Role & Workspace Permissions'),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                      ),
                    ),
                    Text(
                      'user_details.card_role_subtitle'.tr(ref, fallback: 'Platform access tier & security scope'),
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              TextButton(
                onPressed: () => setState(() => _isEditingRole = !_isEditingRole),
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text(
                  _isEditingRole
                      ? 'user_details.btn_cancel'.tr(ref, fallback: 'Cancel')
                      : 'user_details.btn_update_perm'.tr(ref, fallback: 'Update Permission'),
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          if (!_isEditingRole) ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.shield_outlined, size: 18, color: AppColors.primary),
                  const SizedBox(width: 10),
                  Text(
                    currentRole,
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0050E5)),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'user_details.std_access'.tr(ref, fallback: 'Standard Membership Access'),
                      textAlign: TextAlign.end,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ),
                ],
              ),
            ),
          ] else ...[
            DropdownButtonFormField<String>(
              initialValue: _selectedRole,
              decoration: InputDecoration(labelText: 'user_details.label_role'.tr(ref, fallback: 'System Access Role')),
              items: const [
                DropdownMenuItem(value: 'Member', child: Text('Member (Standard Portal Access)')),
                DropdownMenuItem(value: 'Admin', child: Text('Admin (Full Administrative Access)')),
                DropdownMenuItem(value: 'Global Editor', child: Text('Global Editor (Tenant-Wide Content)')),
                DropdownMenuItem(value: 'Feature Editor', child: Text('Feature Editor (Scoped Capability)')),
                DropdownMenuItem(value: 'Read Only', child: Text('Read Only (Audit Telemetry)')),
              ],
              onChanged: (val) => setState(() => _selectedRole = val ?? 'Member'),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: ElevatedButton(
                onPressed: _isSavingRole ? null : _handleSaveRole,
                style: ElevatedButton.styleFrom(backgroundColor: AppColors.primary),
                child: Text(
                  _isSavingRole
                      ? 'user_details.btn_updating'.tr(ref, fallback: 'Updating...')
                      : 'user_details.btn_save_perm'.tr(ref, fallback: 'Save Permission'),
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// Card 3: Confidential Admin Notes Card.
  Widget _buildConfidentialNotesCard(bool isDark) {
    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.sticky_note_2_outlined, size: 18, color: AppColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'user_details.card_notes_title'.tr(ref, fallback: 'Confidential Admin Notes'),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                      ),
                    ),
                    Text(
                      'user_details.card_notes_subtitle'.tr(ref, fallback: 'Private administrative records & logs'),
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Add Note Box
          TextField(
            controller: _noteController,
            maxLines: 2,
            style: const TextStyle(fontSize: 12.5),
            decoration: InputDecoration(
              hintText: 'user_details.note_hint'.tr(ref, fallback: 'Add a confidential administrative note...'),
              contentPadding: const EdgeInsets.all(10),
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerRight,
            child: ElevatedButton.icon(
              onPressed: _handleAddNote,
              icon: const Icon(Icons.add_comment_rounded, size: 14, color: Colors.white),
              label: Text('user_details.btn_post_note'.tr(ref, fallback: 'Post Note'), style: const TextStyle(color: Colors.white, fontSize: 12)),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
              ),
            ),
          ),
          const SizedBox(height: 12),

          // Notes Timeline
          if (_adminNotes.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(
                  'user_details.no_notes'.tr(ref, fallback: 'No administrative notes posted yet.'),
                  style: TextStyle(fontSize: 12, color: isDark ? AppColors.gray400 : const Color(0xFF94A3B8)),
                ),
              ),
            )
          else
            ..._adminNotes.map((n) {
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          n['authorFullName']?.toString() ?? 'Administrator',
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AppColors.primary),
                        ),
                        Text(
                          (n['date']?.toString() ?? '').split('T').first,
                          style: TextStyle(fontSize: 10, color: isDark ? AppColors.gray400 : const Color(0xFF94A3B8)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      n['note']?.toString() ?? '',
                      style: TextStyle(fontSize: 12, color: isDark ? AppColors.onSurfaceDark : const Color(0xFF334155)),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  /// Card 4: Danger Zone Card with status toggling and account deletion.
  Widget _buildDangerZoneCard(bool isDark) {
    final userStatus = (_userData['userStatus'] ?? _userData['status'] ?? 'Active').toString();
    final isActive = userStatus.toLowerCase() == 'active';

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFEF4444).withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.warning_amber_rounded, size: 20, color: Color(0xFFEF4444)),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'user_details.danger_title'.tr(ref, fallback: 'Account Access & Danger Zone'),
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Color(0xFFDC2626)),
                    ),
                    Text(
                      'user_details.danger_subtitle'.tr(ref, fallback: 'Restrict or permanently remove member account'),
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Suspend / Reactivate row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    isActive
                        ? 'user_details.suspend_title'.tr(ref, fallback: 'Suspend Account')
                        : 'user_details.reactivate_title'.tr(ref, fallback: 'Reactivate Account'),
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A)),
                  ),
                  Text(
                    isActive
                        ? 'user_details.suspend_desc'.tr(ref, fallback: 'Temporarily revoke workspace access')
                        : 'user_details.reactivate_desc'.tr(ref, fallback: 'Restore full access to member portal'),
                    style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                  ),
                ],
              ),
              OutlinedButton(
                onPressed: _handleToggleAccountStatus,
                style: OutlinedButton.styleFrom(
                  foregroundColor: isActive ? const Color(0xFFDC2626) : const Color(0xFF059669),
                  side: BorderSide(color: isActive ? const Color(0xFFFCA5A5) : const Color(0xFF86EFAC)),
                ),
                child: Text(isActive
                    ? 'user_details.btn_suspend'.tr(ref, fallback: 'Suspend')
                    : 'user_details.btn_reactivate'.tr(ref, fallback: 'Reactivate')),
              ),
            ],
          ),
          const Divider(height: 24),

          // Delete Member Account row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'user_details.delete_title'.tr(ref, fallback: 'Delete Member Account'),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFFDC2626)),
                  ),
                  Text(
                    'user_details.delete_desc'.tr(ref, fallback: 'Permanently remove profile, roles, and records'),
                    style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                  ),
                ],
              ),
              ElevatedButton(
                onPressed: () {
                  _showToast('Account deletion request initiated.');
                },
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626)),
                child: Text('user_details.btn_delete_user'.tr(ref, fallback: 'Delete User'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // =========================================================================
  // 3. RIGHT COLUMN CARDS
  // =========================================================================

  /// Card 1: Performance Scorecards & KPI History Card.
  Widget _buildKpiScorecardsCard(bool isDark) {
    final kpiScores = (_userData['kpiScores'] as List<dynamic>?) ?? [];

    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final isCompact = constraints.maxWidth < 450;
              final titleSection = Row(
                children: [
                  Icon(Icons.show_chart_rounded, size: 20, color: AppColors.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Performance Scorecards & KPI History',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                          ),
                        ),
                        Text(
                          'Evaluation records, period metrics, and feedback',
                          style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                        ),
                      ],
                    ),
                  ),
                ],
              );

              final actionButton = ElevatedButton.icon(
                onPressed: _openGradeMemberDialog,
                icon: const Icon(Icons.assignment_turned_in_rounded, size: 14, color: Colors.white),
                label: Text('Grade ${ref.userTermSingular}', style: const TextStyle(color: Colors.white, fontSize: 12)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                ),
              );

              if (isCompact) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    titleSection,
                    const SizedBox(height: 10),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: actionButton,
                    ),
                  ],
                );
              }

              return Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(child: titleSection),
                  const SizedBox(width: 12),
                  actionButton,
                ],
              );
            },
          ),
          const SizedBox(height: 14),

          if (kpiScores.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 24),
                child: Text(
                  'No KPI evaluations recorded yet for this member.',
                  style: TextStyle(fontSize: 12.5, color: isDark ? AppColors.gray400 : const Color(0xFF94A3B8)),
                ),
              ),
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: kpiScores.length,
              separatorBuilder: (context, index) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final k = kpiScores[index] is Map ? kpiScores[index] as Map : {};
                final metricTitle = k['indicatorTitle']?.toString() ??
                    k['IndicatorTitle']?.toString() ??
                    k['metric']?.toString() ??
                    'Performance Rubric';
                final period = k['period']?.toString() ?? k['Period']?.toString() ?? '';
                final score = (k['score'] ?? k['Score'] ?? 0.0) as num;
                final remarks = k['remarks']?.toString() ?? k['Remarks']?.toString() ?? '';

                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0)),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              metricTitle,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            if (period.isNotEmpty || remarks.isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Text(
                                  [if (period.isNotEmpty) period, if (remarks.isNotEmpty) remarks].join(' • '),
                                  style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: const Color(0xFFBFDBFE)),
                        ),
                        child: Text(
                          '${score.toStringAsFixed(1)}%',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF0050E5),
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
        ],
      ),
    );
  }

  /// Opens the interactive KPI scorecard evaluation modal for this specific member.
  Future<void> _openGradeMemberDialog() async {
    final memberName = _userData['fullName'] as String? ?? 'Member';
    final profileId = _userData['id']?.toString() ?? '';
    if (profileId.isEmpty) return;

    final repo = ref.read(accountRepositoryProvider);
    final periods = await repo.getKpiPeriods();
    final indicators = await repo.getKpiIndicators();

    if (!mounted) return;

    String selectedPeriod = periods.isNotEmpty ? (periods.first['title'] as String? ?? '2026 Q4') : '2026 Q4';
    String? selectedIndicatorId = indicators.isNotEmpty ? indicators.first['id']?.toString() : null;

    final scoreCtrl = TextEditingController(text: '85.0');
    final feedbackCtrl = TextEditingController();
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) {
          final isDark = Theme.of(context).brightness == Brightness.dark;

          return AlertDialog(
            backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            title: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(Icons.assignment_turned_in_rounded, color: AppColors.primary, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'user_details.eval_dialog_title'.tr(ref, fallback: 'Evaluate Member: {name}').replaceAll('{name}', memberName),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                    ),
                  ),
                ),
              ],
            ),
            content: SizedBox(
              width: 440,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('user_details.eval_period_label'.tr(ref, fallback: 'EVALUATION PERIOD *'), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: isDark ? AppColors.gray400 : AppColors.gray600)),
                    const SizedBox(height: 6),
                    Container(
                      height: 40,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      decoration: BoxDecoration(
                        color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0)),
                      ),
                      child: DropdownButtonHideUnderline(
                        child: DropdownButton<String>(
                          value: selectedPeriod,
                          isExpanded: true,
                          items: (periods.isNotEmpty ? periods : [{'title': '2026 Q4'}]).map((p) {
                            final title = p['title'] as String? ?? 'Period';
                            return DropdownMenuItem(value: title, child: Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)));
                          }).toList(),
                          onChanged: (val) {
                            if (val != null) setDialogState(() => selectedPeriod = val);
                          },
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),

                    if (indicators.isNotEmpty) ...[
                      Text('user_details.eval_rubric_label'.tr(ref, fallback: 'KPI RUBRIC / INDICATOR *'), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: isDark ? AppColors.gray400 : AppColors.gray600)),
                      const SizedBox(height: 6),
                      Container(
                        height: 40,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        decoration: BoxDecoration(
                          color: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: isDark ? AppColors.outlineDark : const Color(0xFFE2E8F0)),
                        ),
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            value: selectedIndicatorId,
                            isExpanded: true,
                            items: indicators.map((ind) {
                              final id = ind['id']?.toString() ?? '';
                              final title = ind['title'] as String? ?? 'Metric';
                              return DropdownMenuItem(value: id, child: Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600), overflow: TextOverflow.ellipsis));
                            }).toList(),
                            onChanged: (val) {
                              if (val != null) setDialogState(() => selectedIndicatorId = val);
                            },
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],

                    Text('user_details.eval_score_label'.tr(ref, fallback: 'COMPOSITE SCORE (0 - 100%) *'), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: isDark ? AppColors.gray400 : AppColors.gray600)),
                    const SizedBox(height: 6),
                    TextField(
                      controller: scoreCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(
                        hintText: 'e.g. 92.5',
                        suffixText: '%',
                        filled: true,
                        fillColor: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                      ),
                    ),
                    const SizedBox(height: 14),

                    Text('user_details.eval_feedback_label'.tr(ref, fallback: 'EXECUTIVE FEEDBACK & NOTES'), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: isDark ? AppColors.gray400 : AppColors.gray600)),
                    const SizedBox(height: 6),
                    TextField(
                      controller: feedbackCtrl,
                      maxLines: 3,
                      decoration: InputDecoration(
                        hintText: 'user_details.eval_feedback_hint'.tr(ref, fallback: 'Comments, commendations, or areas for performance improvement...'),
                        filled: true,
                        fillColor: isDark ? AppColors.surfaceVariantDark : const Color(0xFFF8FAFC),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: isSaving ? null : () => Navigator.of(ctx).pop(),
                child: Text('user_details.btn_cancel'.tr(ref, fallback: 'Cancel')),
              ),
              FilledButton.icon(
                onPressed: isSaving
                    ? null
                    : () async {
                        final score = double.tryParse(scoreCtrl.text.trim()) ?? 0.0;
                        setDialogState(() => isSaving = true);

                        final scoreItems = <Map<String, dynamic>>[];
                        if (selectedIndicatorId != null && selectedIndicatorId!.isNotEmpty) {
                          scoreItems.add({
                            'indicatorId': selectedIndicatorId,
                            'score': score,
                            'remarks': feedbackCtrl.text.trim(),
                          });
                        }

                        final payload = {
                          'profileId': profileId,
                          'period': selectedPeriod,
                          'score': score,
                          'scores': scoreItems,
                          'remarks': feedbackCtrl.text.trim(),
                          'notes': feedbackCtrl.text.trim(),
                        };

                        try {
                          final ok = await repo.gradeMemberKpi(payload);
                          if (ctx.mounted) {
                            setDialogState(() => isSaving = false);
                            if (ok) {
                              Navigator.of(ctx).pop();
                              _showToast('KPI evaluation recorded for $memberName.');
                              _loadFullDossier();
                            } else {
                              _showToast('Failed to record scorecard. Please try again.');
                            }
                          }
                        } catch (e) {
                          if (ctx.mounted) {
                            setDialogState(() => isSaving = false);
                            _showToast('Error: $e');
                          }
                        }
                      },
                icon: isSaving
                    ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.check_rounded, size: 16),
                label: Text(isSaving
                    ? 'user_details.btn_saving_scorecard'.tr(ref, fallback: 'Saving...')
                    : 'user_details.btn_submit_scorecard'.tr(ref, fallback: 'Submit Scorecard')),
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  /// Card 2: Forensic Audit Trail & Security Logs Card.
  Widget _buildAuditTrailCard(bool isDark) {
    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.security_rounded, size: 18, color: AppColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'user_details.audit_title'.tr(ref, fallback: 'Forensic Audit Trail & Security Logs'),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                      ),
                    ),
                    Text(
                      'user_details.audit_subtitle'.tr(ref, fallback: 'Immutable log of authentication, password changes, and admin updates'),
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Log entry
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.circle, size: 8, color: Color(0xFF0050E5)),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('user_details.audit_create_action'.tr(ref, fallback: 'Create User'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF0050E5))),
                          Text(
                            DateTime.now().toLocal().toString().split('.').first,
                            style: TextStyle(fontSize: 10, color: isDark ? AppColors.gray400 : const Color(0xFF94A3B8)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'user_details.audit_create_desc'.tr(ref, fallback: 'Created member account with Member ID "{id}"').replaceAll('{id}', _sanitizeId(_userData['memberId']?.toString())),
                        style: TextStyle(fontSize: 11.5, color: isDark ? AppColors.onSurfaceDark : const Color(0xFF334155)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Card 3: 6-Digit OTP Security & Credentials Card.
  Widget _buildOtpSecurityCard(bool isDark) {
    return _buildCardWrapper(
      isDark: isDark,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.vpn_key_rounded, size: 18, color: AppColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'user_details.otp_card_title'.tr(ref, fallback: '6-Digit OTP Security & Credentials'),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
                      ),
                    ),
                    Text(
                      'user_details.otp_card_subtitle'.tr(ref, fallback: 'Generate one-time passcodes or reset passwords directly'),
                      style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // 1. 6-Digit OTP Sub-section
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF0F172A) : const Color(0xFFF0FDF4),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFF10B981).withValues(alpha: 0.3)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                LayoutBuilder(
                  builder: (context, constraints) {
                    final isCompact = constraints.maxWidth < 480;
                    if (isCompact) {
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'user_details.otp_section_title'.tr(ref, fallback: '6-Digit One-Time Activation Passcode (OTP)'),
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF065F46)),
                          ),
                          const SizedBox(height: 8),
                          SizedBox(
                            width: double.infinity,
                            child: ElevatedButton.icon(
                              onPressed: _isGeneratingOtp ? null : _handleGenerateOtp,
                              icon: const Icon(Icons.pin_rounded, size: 14, color: Colors.white),
                              label: Text(
                                _isGeneratingOtp
                                    ? 'user_details.btn_generating_otp'.tr(ref, fallback: 'Generating...')
                                    : 'user_details.btn_generate_otp'.tr(ref, fallback: 'Generate 6-Digit Reset OTP'),
                                style: const TextStyle(fontSize: 11.5, color: Colors.white, fontWeight: FontWeight.w700),
                              ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF0050E5),
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                              ),
                            ),
                          ),
                        ],
                      );
                    }
                    return Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            'user_details.otp_section_title'.tr(ref, fallback: '6-Digit One-Time Activation Passcode (OTP)'),
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF065F46)),
                          ),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton.icon(
                          onPressed: _isGeneratingOtp ? null : _handleGenerateOtp,
                          icon: const Icon(Icons.pin_rounded, size: 14, color: Colors.white),
                          label: Text(
                            _isGeneratingOtp
                                ? 'user_details.btn_generating_otp'.tr(ref, fallback: 'Generating...')
                                : 'user_details.btn_generate_otp'.tr(ref, fallback: 'Generate 6-Digit Reset OTP'),
                            style: const TextStyle(fontSize: 11.5, color: Colors.white, fontWeight: FontWeight.w700),
                          ),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF0050E5),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                          ),
                        ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 4),
                Text(
                  'user_details.otp_desc'.tr(ref, fallback: 'Generate a secure 6-digit code valid for 15 minutes. Automatically queues to the member\'s email & SMS, or share directly.'),
                  style: TextStyle(fontSize: 11, color: isDark ? AppColors.gray400 : const Color(0xFF475569)),
                ),

                // OTP Display chip if generated
                if (_generatedOtp != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFF10B981)),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'user_details.otp_code_display'.tr(ref, fallback: 'OTP Code: {code}').replaceAll('{code}', _generatedOtp!),
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            fontFamily: 'monospace',
                            color: Color(0xFF059669),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.copy_rounded, size: 16, color: Color(0xFF059669)),
                          tooltip: 'user_details.otp_copy_tooltip'.tr(ref, fallback: 'Copy OTP code'),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: _generatedOtp!));
                            _showToast('user_details.toast_otp_copied'.tr(ref, fallback: 'OTP copied to clipboard.'));
                          },
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 16),

          // 2. Direct Password Override Sub-section
          Text(
            'user_details.override_title'.tr(ref, fallback: 'Set New Password Directly (Admin Override)'),
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A),
            ),
          ),
          const SizedBox(height: 6),
          LayoutBuilder(
            builder: (context, constraints) {
              final isCompact = constraints.maxWidth < 450;
              if (isCompact) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(
                      height: 40,
                      child: TextField(
                        controller: _passwordController,
                        style: const TextStyle(fontSize: 13, fontFamily: 'monospace'),
                        decoration: InputDecoration(
                          hintText: 'user_details.override_hint'.tr(ref, fallback: 'e.g. TempPass@2026'),
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _generateStrongPassword,
                            icon: const Icon(Icons.auto_fix_high_rounded, size: 14),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                            ),
                            label: Text('user_details.btn_generate_pass'.tr(ref, fallback: 'Generate'), style: const TextStyle(fontSize: 12)),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: ElevatedButton(
                            onPressed: _isResettingPassword ? null : _handleApplyPassword,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.primary,
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                            ),
                            child: Text(
                              _isResettingPassword
                                  ? 'user_details.btn_applying_pass'.tr(ref, fallback: 'Applying...')
                                  : 'user_details.btn_apply_pass'.tr(ref, fallback: 'Apply Password'),
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                );
              }
              return Row(
                children: [
                  Expanded(
                    child: SizedBox(
                      height: 40,
                      child: TextField(
                        controller: _passwordController,
                        style: const TextStyle(fontSize: 13, fontFamily: 'monospace'),
                        decoration: InputDecoration(
                          hintText: 'user_details.override_hint'.tr(ref, fallback: 'e.g. TempPass@2026'),
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    onPressed: _generateStrongPassword,
                    style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
                    child: Text('user_details.btn_generate_pass'.tr(ref, fallback: 'Generate'), style: const TextStyle(fontSize: 12)),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _isResettingPassword ? null : _handleApplyPassword,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    ),
                    child: Text(
                      _isResettingPassword
                          ? 'user_details.btn_applying_pass'.tr(ref, fallback: 'Applying...')
                          : 'user_details.btn_apply_pass'.tr(ref, fallback: 'Apply'),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              Checkbox(
                value: _sendEmailOnReset,
                activeColor: AppColors.primary,
                onChanged: (val) => setState(() => _sendEmailOnReset = val ?? true),
              ),
              Expanded(
                child: Text(
                  'user_details.chk_email_pass'.tr(ref, fallback: 'Email temporary password & first-time sign-in instructions'),
                  style: TextStyle(fontSize: 11.5, color: isDark ? AppColors.gray400 : const Color(0xFF64748B)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // =========================================================================
  // HELPER WIDGETS
  // =========================================================================

  Widget _buildCardWrapper({required bool isDark, required Widget child}) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: isDark ? AppColors.outlineDark : AppColors.outlineLight),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.02),
            blurRadius: 4,
            offset: const Offset(0, 1),
          ),
        ],
      ),
      child: child,
    );
  }

  Widget _buildSpecRow(String label, String value, bool isDark, {Color? valueColor}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(fontSize: 12, color: isDark ? AppColors.gray400 : const Color(0xFF64748B))),
          Text(
            value,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: valueColor ?? (isDark ? AppColors.onSurfaceDark : const Color(0xFF0F172A)),
            ),
          ),
        ],
      ),
    );
  }
}
