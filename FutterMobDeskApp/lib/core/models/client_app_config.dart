/// Represents dynamic third-party integration keys, Central Dual-Terminology labels,
/// and platform operational parameters fetched dynamically from the Central Master Catalog on startup.
class ClientAppConfig {
  final String platformName;
  final String? oneSignalAppId;
  final String? sentryDsn;
  final String? cloudflareTurnstileSiteKey;
  final bool isMaintenanceMode;
  final String? maintenanceMessage;
  final String minimumAppVersion;
  final String internalUserTermSingular;
  final String internalUserTermPlural;
  final String customerTermSingular;
  final String customerTermPlural;

  const ClientAppConfig({
    this.platformName = 'Ozikol',
    this.oneSignalAppId,
    this.sentryDsn,
    this.cloudflareTurnstileSiteKey,
    this.isMaintenanceMode = false,
    this.maintenanceMessage,
    this.minimumAppVersion = '1.0.0',
    this.internalUserTermSingular = 'User',
    this.internalUserTermPlural = 'Users',
    this.customerTermSingular = 'Customer',
    this.customerTermPlural = 'Customers',
  });

  Map<String, dynamic> toJson() {
    return {
      'platformName': platformName,
      'oneSignalAppId': oneSignalAppId,
      'sentryDsn': sentryDsn,
      'cloudflareTurnstileSiteKey': cloudflareTurnstileSiteKey,
      'isMaintenanceMode': isMaintenanceMode,
      'maintenanceMessage': maintenanceMessage,
      'minimumAppVersion': minimumAppVersion,
      'internalUserTermSingular': internalUserTermSingular,
      'internalUserTermPlural': internalUserTermPlural,
      'customerTermSingular': customerTermSingular,
      'customerTermPlural': customerTermPlural,
    };
  }

  factory ClientAppConfig.fromJson(Map<String, dynamic> json) {
    final rawIntSing = (json['internalUserTermSingular'] as String?)?.trim();
    final rawIntPlur = (json['internalUserTermPlural'] as String?)?.trim();
    final rawCustSing = (json['customerTermSingular'] as String?)?.trim();
    final rawCustPlur = (json['customerTermPlural'] as String?)?.trim();

    return ClientAppConfig(
      platformName: json['platformName'] as String? ?? 'Ozikol',
      oneSignalAppId: json['oneSignalAppId'] as String?,
      sentryDsn: json['sentryDsn'] as String?,
      cloudflareTurnstileSiteKey: json['cloudflareTurnstileSiteKey'] as String?,
      isMaintenanceMode: json['isMaintenanceMode'] as bool? ?? false,
      maintenanceMessage: json['maintenanceMessage'] as String?,
      minimumAppVersion: json['minimumAppVersion'] as String? ?? '1.0.0',
      internalUserTermSingular: (rawIntSing != null && rawIntSing.isNotEmpty) ? rawIntSing : 'User',
      internalUserTermPlural: (rawIntPlur != null && rawIntPlur.isNotEmpty) ? rawIntPlur : 'Users',
      customerTermSingular: (rawCustSing != null && rawCustSing.isNotEmpty) ? rawCustSing : 'Customer',
      customerTermPlural: (rawCustPlur != null && rawCustPlur.isNotEmpty) ? rawCustPlur : 'Customers',
    );
  }
}
