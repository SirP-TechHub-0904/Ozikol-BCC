using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddProductExpiryAndBusinessCategory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BcpBroadcastCampaigns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Channel = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Body = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    TemplateName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    MetadataJson = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    ContactListId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TargetLabel = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    TotalRecipients = table.Column<int>(type: "int", nullable: false),
                    SentCount = table.Column<int>(type: "int", nullable: false),
                    FailedCount = table.Column<int>(type: "int", nullable: false),
                    UnitsConsumed = table.Column<int>(type: "int", nullable: false),
                    CreatedByEmail = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    SentAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpBroadcastCampaigns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpBroadcastContactLists",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    SourceType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpBroadcastContactLists", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpBroadcastSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmailMode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    SendingDomain = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    FromName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    FromEmail = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ReplyToEmail = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    PostmarkServerToken = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    ZeptoMailSendMailToken = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    SmtpHost = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    SmtpPort = table.Column<int>(type: "int", nullable: false),
                    SmtpUsername = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    SmtpPassword = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    SmtpUseSsl = table.Column<bool>(type: "bit", nullable: false),
                    MailcowDailyLimit = table.Column<int>(type: "int", nullable: false),
                    MailcowSentToday = table.Column<int>(type: "int", nullable: false),
                    MailcowCounterDateUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    SpfRecord = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DkimHost = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    DkimValue = table.Column<string>(type: "nvarchar(1500)", maxLength: 1500, nullable: true),
                    DmarcRecord = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DnsVerified = table.Column<bool>(type: "bit", nullable: false),
                    SpfVerified = table.Column<bool>(type: "bit", nullable: false),
                    DkimVerified = table.Column<bool>(type: "bit", nullable: false),
                    DmarcVerified = table.Column<bool>(type: "bit", nullable: false),
                    DnsLastCheckedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    IncludeUnsubscribeFooter = table.Column<bool>(type: "bit", nullable: false),
                    SmsMode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    SmsUnitBalance = table.Column<int>(type: "int", nullable: false),
                    PlatformSenderId = table.Column<string>(type: "nvarchar(11)", maxLength: 11, nullable: true),
                    PlatformSenderIdStatus = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PlatformSenderIdNote = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    ByoSmsProvider = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    ByoSmsApiKey = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    ByoSmsSenderId = table.Column<string>(type: "nvarchar(15)", maxLength: 15, nullable: true),
                    WhatsAppEnabled = table.Column<bool>(type: "bit", nullable: false),
                    WhatsAppPhoneNumberId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    WhatsAppWabaId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    WhatsAppAccessToken = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    WhatsAppWebhookVerifyToken = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    PushEnabled = table.Column<bool>(type: "bit", nullable: false),
                    InAppEnabled = table.Column<bool>(type: "bit", nullable: false),
                    InAppDefaultRetentionDays = table.Column<int>(type: "int", nullable: false),
                    InAppAllowUrgentBanners = table.Column<bool>(type: "bit", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpBroadcastSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpBroadcastLogs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CampaignId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Channel = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Recipient = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    RecipientName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    Provider = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    ProviderMessageId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ErrorMessage = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    UnitsCharged = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpBroadcastLogs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BcpBroadcastLogs_BcpBroadcastCampaigns_CampaignId",
                        column: x => x.CampaignId,
                        principalTable: "BcpBroadcastCampaigns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BcpBroadcastContacts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ContactListId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FullName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    Email = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    PhoneNumber = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    WhatsAppNumber = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    ExternalUserId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    Tags = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    SourceModule = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    EmailOptOut = table.Column<bool>(type: "bit", nullable: false),
                    SmsOptOut = table.Column<bool>(type: "bit", nullable: false),
                    WhatsAppOptOut = table.Column<bool>(type: "bit", nullable: false),
                    PushOptOut = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpBroadcastContacts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BcpBroadcastContacts_BcpBroadcastContactLists_ContactListId",
                        column: x => x.ContactListId,
                        principalTable: "BcpBroadcastContactLists",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpBroadcastContacts_ContactListId",
                table: "BcpBroadcastContacts",
                column: "ContactListId");

            migrationBuilder.CreateIndex(
                name: "IX_BcpBroadcastLogs_CampaignId",
                table: "BcpBroadcastLogs",
                column: "CampaignId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BcpBroadcastContacts");

            migrationBuilder.DropTable(
                name: "BcpBroadcastLogs");

            migrationBuilder.DropTable(
                name: "BcpBroadcastSettings");

            migrationBuilder.DropTable(
                name: "BcpBroadcastContactLists");

            migrationBuilder.DropTable(
                name: "BcpBroadcastCampaigns");
        }
    }
}
