-- ============================================================================
-- 20261226120000_pools_format
-- Pétankup — second format de tournoi : poules puis phase finale (ticket 2,
-- docs/spec_poules_phase_finale.md).
--
-- Seule dans son fichier : PostgreSQL interdit d'utiliser une valeur d'enum
-- dans la transaction qui l'ajoute. La migration suivante
-- (20261226120100_start_pool_tournament) s'en sert.
--
-- Sans effet visible : aucun écran ne propose encore ce format.
--
-- Idempotence : add value if not exists.
-- ============================================================================

alter type public.tournament_format add value if not exists 'pools';
