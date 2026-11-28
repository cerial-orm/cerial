/**
 * Unified E2E Test Helper
 *
 * Single source of truth for all E2E test infrastructure.
 * Combines the best implementations from all domain-specific helpers.
 *
 * Provides:
 * - Client factory and configuration
 * - Table cleanup and truncation utilities
 * - Unique ID and email generators
 * - Comprehensive table registry for all schema types
 */

import { CerialClient } from './generated/client';
import { resolveTestDatabase } from './run-guard';

// Re-export client class and all generated models
export { CerialClient } from './generated/client';
export type * from './generated/models';

/**
 * Test database configuration
 * Matches CLAUDE.md settings for local SurrealDB instance
 */
export const testConfig = {
  url: 'http://127.0.0.1:8000',
  namespace: 'main',
  database: resolveTestDatabase(),
  auth: {
    username: 'root',
    password: 'root',
  },
};

/**
 * Factory function to create a new client instance
 */
export function createTestClient(): CerialClient {
  return new CerialClient();
}

/**
 * Clean up specific tables by deleting all rows.
 * Schema setup is handled globally by preload via globalCleanup().
 * This is a lightweight per-file cleanup — preserves schema, just clears data.
 *
 * Use in `beforeAll` for test suite setup.
 * Requires explicit table list to prevent accidental data loss.
 */
export async function cleanupTables(client: CerialClient, tables: string[]): Promise<void> {
  const surreal = client.getSurreal();
  if (!surreal) return;

  for (const table of tables) {
    try {
      await surreal.query(`DELETE FROM ${table};`);
    } catch {
      // Ignore errors - table may not exist
    }
  }
}

/**
 * Global cleanup — removes ALL known tables, resets migration state, and re-runs migrations.
 * Called once during preload to set up the database schema before any test files run.
 */
export async function globalCleanup(client: CerialClient): Promise<void> {
  const surreal = client.getSurreal();
  if (!surreal) return;

  const allTables = new Set<string>();

  for (const tableList of Object.values(tables)) {
    for (const table of tableList) {
      allTables.add(table);
    }
  }

  for (const table of allTables) {
    try {
      await surreal.query(`REMOVE TABLE IF EXISTS ${table};`);
    } catch {
      // Ignore errors - table may not exist
    }
  }

  client.resetMigrationState();
  await client.migrate();
}

/**
 * Drop the persisted migration state of the named models, so a fresh client has to migrate them instead of
 * trusting the state the preload's migrate() left. For tests that assert which models a client migrated.
 *
 * Scoped to the named models because the state outlives the file: every later file on the same database would
 * otherwise re-apply all models on its first `ensureMigrated()`, which takes seconds under a parallel run.
 */
export async function forgetMigrationState(client: CerialClient, models: readonly string[]): Promise<void> {
  await client
    .getSurreal()
    ?.query(`DELETE _cerial_migrations WHERE kind = 'model' AND record::id(id)[1] IN $models`, { models });
}

/**
 * Truncate specific tables by deleting all rows.
 * Lightweight alternative to cleanupTables — preserves schema, just clears data.
 * Use in `beforeEach` for fast per-test cleanup.
 */
export async function truncateTables(client: CerialClient, tablesToTruncate: string[]): Promise<void> {
  const surreal = client.getSurreal();
  if (!surreal) return;

  for (const table of tablesToTruncate) {
    try {
      await surreal.query(`DELETE FROM ${table};`);
    } catch {
      // Ignore errors - table may not exist yet
    }
  }
}

/**
 * Generate a unique ID suffix for test isolation
 */
export function uniqueId(): string {
  return Math.random().toString(36).substring(2, 8);
}

/**
 * Create a unique email for testing
 */
export function uniqueEmail(prefix = 'test'): string {
  return `${prefix}-${uniqueId()}@example.com`;
}

/**
 * Comprehensive table registry for all schema types
 * Maps schema files to their corresponding table names (snake_case)
 */
export const tables = {
  // ── Core ──
  core: ['user', 'profile', 'post', 'tag', 'array_decorator_test'],
  basics: ['basics_user', 'basics_profile', 'basics_post', 'basics_tag'],

  // ── Relations ──
  oneToOneRequired: ['user_required', 'profile_required'],
  oneToOneOptional: ['user_optional', 'profile_optional'],
  oneToOneSingleSided: ['user_single_sided', 'profile_single_sided'],
  oneToManyRequired: ['author', 'post_required'],
  oneToManyOptional: ['publisher', 'book'],
  oneToManySingleSided: ['article', 'comment'],
  manyToMany: ['student', 'course'],
  manyToOneDirectional: ['blogger', 'label'],
  selfRefOneToOne: ['person'],
  selfRefOneToOneWithReverse: ['assistant'],
  selfRefOneToMany: ['employee_single_sided'],
  selfRefOneToManyWithReverse: ['employee_with_reports'],
  selfRefOneToManyNoAction: ['employee_no_action'],
  selfRefTree: ['category_tree'],
  selfRefManyToManySymmetric: ['friend'],
  selfRefSingleSidedArray: ['social_user'],
  multiRelation: ['writer', 'document'],
  mixedOptionality: ['customer', 'agent', 'purchase_order'],
  kitchenSink: [
    'kitchen_sink_user',
    'kitchen_sink_profile',
    'kitchen_sink_post',
    'kitchen_sink_tag',
    'kitchen_sink_settings',
    'kitchen_sink_badge',
  ],
  relationWithObjects: ['rel_obj_company', 'rel_obj_employee'],
  nestedCreateDecorators: ['nc_holder', 'nc_group', 'nc_doc'],

  // ── Decorators ──
  oneToOneCascade: ['user_cascade', 'profile_cascade'],
  oneToOneRestrict: ['user_restrict', 'profile_restrict'],
  oneToOneNoAction: ['user_no_action', 'profile_no_action'],
  oneToOneSetNull: ['user_set_null', 'profile_set_null'],
  oneToOneSetNone: ['user_set_none', 'profile_set_none'],
  oneToManyCascade: ['team', 'member'],
  oneToManyRestrict: ['department', 'employee'],
  oneToManyNoAction: ['team_no_action', 'member_no_action'],
  oneToManySetNull: ['team_set_null', 'member_set_null'],
  onDeleteSelfRef: ['od_folder'],
  onDeleteChain: ['od_grandparent', 'od_parent', 'od_child'],
  onDeleteDeep: [
    'dd_root',
    'dd_one',
    'dd_two',
    'dd_at_two_cascade',
    'dd_at_two_restrict',
    'dd_at_two_set_null',
    'dd_at_two_set_none',
    'dd_at_two_no_action',
    'dd_at_three_cascade',
    'dd_at_three_restrict',
    'dd_at_three_set_null',
    'dd_at_three_set_none',
    'dd_at_three_no_action',
    'dd_tree',
    'dd_ping',
    'dd_pong',
  ],
  readonly: ['readonly_test', 'readonly_record'],
  timestamps: ['timestamp_test'],
  defaultAlways: ['content_item'],
  set: ['set_basic', 'set_decimal', 'set_nested'],
  indexes: ['staff', 'warehouse', 'registration', 'attendee', 'workshop', 'depot', 'ticket', 'booking'],
  uniqueNulls: ['nn_user', 'nn_slot', 'nn_plain_slot'],
  scalarArrays: ['scalar_arrays'],
  flexible: ['flex_user'],

  // ── Complex Types ──
  objects: ['object_test_user', 'object_test_order'],
  objectDecorators: ['obj_dec_user'],
  tuples: [
    'tuple_basic',
    'tuple_nested',
    'tuple_obj_in_tuple',
    'tuple_in_obj',
    'tuple_with_relation',
    'tuple_related_post',
    'tuple_deep_nest',
    'tuple_nullable',
    'tuple_stamped',
    'tuple_defaulted',
    'tuple_decorated_nest',
    'tuple_literal_element',
  ],
  literals: [
    'literal_basic',
    'literal_unique',
    'literal_defaults',
    'literal_broad',
    'literal_extended',
    'literal_numeric',
    'literal_with_object',
    'literal_with_tuple',
    'literal_with_object_variant',
    'literal_with_both',
    'literal_with_object_opt',
    'literal_number_kinds',
    'literal_object_array',
  ],
  enums: ['enum_basic', 'enum_unique', 'enum_defaults', 'enum_multiple', 'enum_with_object', 'enum_literal_ref'],
  nestedMembership: ['nm_object_doc', 'nm_tuple_doc'],

  // ── Data Types ──
  uuid: ['uuid_basic', 'uuid_decorated', 'uuid_with_object', 'uuid_with_tuple', 'uuid_auto_object', 'uuid_auto_tuple'],
  number: ['number_basic', 'number_decorated', 'number_with_object', 'number_with_tuple'],
  sizedNumbers: [
    'sz_int8',
    'sz_uint8',
    'sz_int16',
    'sz_uint16',
    'sz_int32',
    'sz_uint32',
    'sz_uint64',
    'sz_float16',
    'sz_float32',
    'sz_owner',
    'sz_reading',
    'sz_raw_holder',
  ],
  relationOperands: ['ro_owner', 'ro_kit', 'ro_tag', 'ro_item'],
  duration: ['duration_basic', 'duration_decorated', 'duration_with_object', 'duration_with_tuple'],
  decimal: ['decimal_basic', 'decimal_decorated', 'decimal_with_object', 'decimal_with_tuple'],
  bytes: ['bytes_basic', 'bytes_with_object', 'bytes_with_tuple'],
  geometry: ['geometry_basic', 'geometry_with_object', 'geometry_with_tuple', 'geometry_multi'],
  any: ['any_basic', 'any_with_object', 'any_decorated', 'any_unique'],

  // ── Extends (Features) ──
  extendsModel: [
    'ext_user',
    'ext_admin',
    'ext_moderator',
    'ext_super_admin',
    'ext_premium_user',
    'ext_system_admin',
    'ext_private_user',
    'ext_profile',
    'ext_empty_child',
  ],
  extendsObject: ['ext_address_user', 'ext_chain_model'],
  extendsTuple: ['ext_tuple_model', 'ext_tuple_by_name'],
  extendsEnum: ['ext_enum_model', 'ext_enum_container'],
  extendsLiteral: ['ext_literal_model', 'ext_literal_container', 'ext_literal_quoted'],
  extendsCrossFile: [
    'ext_cross_user',
    'ext_cross_admin',
    'ext_cross_moderator',
    'ext_cross_premium',
    'ext_cross_profile',
    'ext_cross_private',
  ],
  extendsMultiLevel: [
    'ext_l4_concrete',
    'ext_l4_alt_concrete',
    'ext_l4_pick_concrete',
    'ext_l4_omit_concrete',
    'ext_l5_very_deep',
    'ext_l6_ultra_deep',
    'ext_p4_concrete',
  ],
  extendsRelations: [
    'ext_rel_blog_author',
    'ext_rel_blog_post',
    'ext_rel_project',
    'ext_rel_blog_tag',
    'ext_rel_blog_post_tag',
    'ext_rel_post_summary',
    'ext_rel_post_archive',
    'ext_rel_comment',
    'ext_rel_comment_moderated',
  ],

  // ── Features ──
  typedIds: [
    'int_id_model',
    'number_id_model',
    'string_id_model',
    'uuid_id_model',
    'tuple_id_model',
    'object_id_model',
    'union_id_model',
    'int_union_id_model',
    'fk_target_int_id',
    'fk_child_model',
    'standalone_ref_model',
  ],
  uuidFk: ['uuid_fk_target', 'uuid_fk_owner', 'uuid_fk_optional', 'uuid_fk_multi'],
  whereOperandEdges: ['wo_holder', 'wo_post', 'wo_tag'],
  unset: ['unset_test'],
  placeholderNames: ['pn_owner', 'pn_item', 'pn_tag', 'pn_post'],
  transactionPrefix: ['txp_acct', 'txp_post'],
  groupBy: ['gb_author', 'gb_tag', 'gb_order', 'gb_label', 'gb_bare'],

  // ── Multi-schema runtime (fixtures under tests/fixtures/multi-schema) ──
  multiSchemaRuntime: ['ms_rt_alpha_user', 'ms_rt_alpha_note', 'ms_rt_beta_account', 'ms_rt_shared'],
};
