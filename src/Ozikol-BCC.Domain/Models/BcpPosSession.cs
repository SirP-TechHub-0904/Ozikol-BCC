using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Tracks a single POS cashier session from clicking "Start Sales" (Time In) until "Close Register" (Time Out).
    /// </summary>
    public class BcpPosSession
    {
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Human-readable POS cashier session identifier (e.g. "POS-SHF-20261209-0001").</summary>
        [Required]
        [StringLength(40)]
        public string PosCashierId { get; set; } = string.Empty;

        /// <summary>AspNetUsers ID of the cashier who opened this POS session.</summary>
        [Required]
        [StringLength(450)]
        public string CashierUserId { get; set; } = string.Empty;

        /// <summary>Full display name of the cashier at session start.</summary>
        [Required]
        [StringLength(200)]
        public string CashierFullName { get; set; } = string.Empty;

        /// <summary>UTC timestamp when the cashier entered the POS register.</summary>
        public DateTime TimeInUtc { get; set; } = DateTime.UtcNow;

        /// <summary>UTC timestamp when the cashier closed the register (null while active/open).</summary>
        public DateTime? TimeOutUtc { get; set; }

        /// <summary>Session status: "Open" or "Closed".</summary>
        [Required]
        [StringLength(20)]
        public string Status { get; set; } = "Open";

        /// <summary>Total number of POS orders completed during this session.</summary>
        public int TotalOrders { get; set; } = 0;

        /// <summary>Total Cash sales recorded in this session.</summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal CashTotal { get; set; } = 0m;

        /// <summary>Total Card sales recorded in this session.</summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal CardTotal { get; set; } = 0m;

        /// <summary>Total Bank Transfer sales recorded in this session.</summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal TransferTotal { get; set; } = 0m;

        /// <summary>Combined total sales (Cash + Card + Transfer) recorded in this session.</summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal GrandTotal { get; set; } = 0m;

        /// <summary>Optional notes captured when closing the register.</summary>
        [StringLength(500)]
        public string? ClosingNotes { get; set; }
    }
}
