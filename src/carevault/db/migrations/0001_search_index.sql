-- Full-text index: one row per visit. `content` is rebuilt by src/features/search/indexer.ts
-- whenever a visit, its documents/tags, or its hospital/doctor change.
CREATE VIRTUAL TABLE `search_index` USING fts5(
  `visit_id` UNINDEXED,
  `content`,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3'
);
