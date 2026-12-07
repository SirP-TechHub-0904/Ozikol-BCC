using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Join entity linking a workspace member (<see cref="Profile"/>) to one or more
    /// tenant-defined <see cref="BcpUserGroup"/> permission blueprints.
    /// Enables multi-group membership where a user's effective permission for any feature
    /// or sub-role resolves to the highest granted action level across all assigned groups.
    /// </summary>
    [Table("BcpUserGroupMemberships")]
    public class BcpUserGroupMembership
    {
        /// <summary>
        /// Unique primary key identifier for the membership record.
        /// </summary>
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>
        /// Foreign key referencing the member's <see cref="Profile.Id"/>.
        /// </summary>
        [Required]
        [MaxLength(450)]
        public string ProfileId { get; set; } = string.Empty;

        /// <summary>
        /// Navigation property referencing the assigned member profile.
        /// </summary>
        [ForeignKey(nameof(ProfileId))]
        public Profile? Profile { get; set; }

        /// <summary>
        /// Foreign key referencing the assigned <see cref="BcpUserGroup.Id"/>.
        /// </summary>
        [Required]
        public Guid BcpUserGroupId { get; set; }

        /// <summary>
        /// Navigation property referencing the assigned user group blueprint.
        /// </summary>
        [ForeignKey(nameof(BcpUserGroupId))]
        public BcpUserGroup? BcpUserGroup { get; set; }

        /// <summary>
        /// UTC timestamp when the member was added to this user group.
        /// </summary>
        public DateTime AssignedUtc { get; set; } = DateTime.UtcNow;
    }
}
