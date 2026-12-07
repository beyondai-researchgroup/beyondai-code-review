-- 060_research_design_esi.sql
-- Research design aligned with the course "Empirijsko softversko inzenjerstvo" (ESI 2026, "Dizajniranje eksperimenata u softverskom
-- inzenjerstvu"): research question + formal hypotheses, the variable roles of the lecture (factor, response, constant, blocking) with
-- their source, the five named designs, sampling, and a table of threats to validity with the design decision that answers each.
--
-- Purely additive and idempotent. No existing value is removed or renamed:
--   * every old CHECK list is only EXTENDED (FactorStructure gains FRACTIONAL / NESTED, ResearchVariable.Role gains BLOCKING),
--   * every new column is nullable,
--   * the two new tables are only read and written by research-design routes that refuse a CLASSIC research (NOT_PROTOCOL).
-- Participant, group, task, protocol and assignment data are not touched, so a running study is unaffected.

ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "ResearchQuestion"   TEXT;
ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "NamedDesign"        VARCHAR(30);   -- one of the five designs of the lecture
ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "SamplingStrategy"   VARCHAR(30);
ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "Population"         VARCHAR(1000); -- target population
ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "PlannedSampleSize"  INT;
ALTER TABLE "ResearchDesign" ADD COLUMN IF NOT EXISTS "AssignmentNotes"    VARCHAR(1000); -- how the random assignment is done, and by whom

ALTER TABLE "ResearchVariable" ADD COLUMN IF NOT EXISTS "Scale"  VARCHAR(20);  -- response variable: NOMINAL | ORDINAL | INTERVAL | RATIO
ALTER TABLE "ResearchVariable" ADD COLUMN IF NOT EXISTS "Source" VARCHAR(20);  -- extraneous variable: SUBJECTS | OBJECTS | ENVIRONMENT | TIME

DO $$ BEGIN
    ALTER TABLE "ResearchDesign" DROP CONSTRAINT IF EXISTS "ResearchDesign_FactorStructure_check";
    ALTER TABLE "ResearchDesign" ADD CONSTRAINT "ResearchDesign_FactorStructure_check"
        CHECK ("FactorStructure" IS NULL OR "FactorStructure" IN ('SINGLE_FACTOR','FACTORIAL','FRACTIONAL','NESTED'));
END $$;

DO $$ BEGIN
    ALTER TABLE "ResearchDesign" DROP CONSTRAINT IF EXISTS "ResearchDesign_NamedDesign_check";
    ALTER TABLE "ResearchDesign" ADD CONSTRAINT "ResearchDesign_NamedDesign_check"
        CHECK ("NamedDesign" IS NULL OR "NamedDesign" IN ('D1_BETWEEN_ONE_OBJECT','D2_WITHIN_ONE_OBJECT','D3_WITHIN_TWO_OBJECTS','D4_AB_BLOCKED','D5_CROSSOVER'));
    ALTER TABLE "ResearchDesign" DROP CONSTRAINT IF EXISTS "ResearchDesign_SamplingStrategy_check";
    ALTER TABLE "ResearchDesign" ADD CONSTRAINT "ResearchDesign_SamplingStrategy_check"
        CHECK ("SamplingStrategy" IS NULL OR "SamplingStrategy" IN ('CONVENIENCE','SIMPLE_RANDOM','STRATIFIED','SYSTEMATIC','CLUSTER','SNOWBALL','QUOTA'));
    ALTER TABLE "ResearchDesign" DROP CONSTRAINT IF EXISTS "ResearchDesign_PlannedSampleSize_check";
    ALTER TABLE "ResearchDesign" ADD CONSTRAINT "ResearchDesign_PlannedSampleSize_check"
        CHECK ("PlannedSampleSize" IS NULL OR "PlannedSampleSize" BETWEEN 1 AND 100000);
END $$;

DO $$ BEGIN
    ALTER TABLE "ResearchVariable" DROP CONSTRAINT IF EXISTS "ResearchVariable_Role_check";
    ALTER TABLE "ResearchVariable" ADD CONSTRAINT "ResearchVariable_Role_check"
        CHECK ("Role" IN ('INDEPENDENT','DEPENDENT','CONTROL','BLOCKING','MODERATOR','MEDIATOR','COVARIATE'));
    ALTER TABLE "ResearchVariable" DROP CONSTRAINT IF EXISTS "ResearchVariable_Scale_check";
    ALTER TABLE "ResearchVariable" ADD CONSTRAINT "ResearchVariable_Scale_check"
        CHECK ("Scale" IS NULL OR "Scale" IN ('NOMINAL','ORDINAL','INTERVAL','RATIO'));
    ALTER TABLE "ResearchVariable" DROP CONSTRAINT IF EXISTS "ResearchVariable_Source_check";
    ALTER TABLE "ResearchVariable" ADD CONSTRAINT "ResearchVariable_Source_check"
        CHECK ("Source" IS NULL OR "Source" IN ('SUBJECTS','OBJECTS','ENVIRONMENT','TIME'));
END $$;

-- Formal hypotheses: a null hypothesis and an alternative one, two-sided unless the direction is argued for.
CREATE TABLE IF NOT EXISTS "ResearchHypothesis" (
    "Id"         SERIAL PRIMARY KEY,
    "ResearchId" INT NOT NULL REFERENCES "Research"("Id") ON DELETE CASCADE,
    "SortOrder"  INT NOT NULL DEFAULT 0,
    "Label"      VARCHAR(20) NOT NULL DEFAULT '',
    "NullText"   VARCHAR(1000) NOT NULL,
    "AltText"    VARCHAR(1000) NOT NULL,
    "Direction"  VARCHAR(12) NOT NULL DEFAULT 'TWO_SIDED',
    CHECK ("Direction" IN ('TWO_SIDED','ONE_SIDED'))
);
CREATE INDEX IF NOT EXISTS "IX_ResearchHypothesis_Research" ON "ResearchHypothesis" ("ResearchId", "SortOrder");

-- Threats to validity and the design decision that answers each ("Pretnje resene dizajnom").
CREATE TABLE IF NOT EXISTS "ResearchThreat" (
    "Id"           SERIAL PRIMARY KEY,
    "ResearchId"   INT NOT NULL REFERENCES "Research"("Id") ON DELETE CASCADE,
    "SortOrder"    INT NOT NULL DEFAULT 0,
    "ValidityType" VARCHAR(12) NOT NULL DEFAULT 'INTERNAL',
    "Threat"       VARCHAR(300) NOT NULL,
    "Decision"     VARCHAR(500),
    "Strategy"     VARCHAR(20),
    CHECK ("ValidityType" IN ('CONCLUSION','INTERNAL','CONSTRUCT','EXTERNAL')),
    CHECK ("Strategy" IS NULL OR "Strategy" IN ('RANDOMIZATION','BLOCKING','CONSTANCY','BETWEEN_SUBJECTS','ISOLATION','BLINDING','ACCEPTED'))
);
CREATE INDEX IF NOT EXISTS "IX_ResearchThreat_Research" ON "ResearchThreat" ("ResearchId", "SortOrder");
