ALTER TABLE "GameMode"
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "accentColor" TEXT NOT NULL DEFAULT '#17623C',
  ADD COLUMN "artworkKey" TEXT NOT NULL DEFAULT 'generic',
  ADD COLUMN "requiresMedia" BOOLEAN NOT NULL DEFAULT false;

UPDATE "GameMode" SET
  "sortOrder" = CASE "code"
    WHEN 'quiz-ivoirien' THEN 10
    WHEN 'expressions' THEN 20
    WHEN 'proverbes' THEN 30
    WHEN 'qui-suis-je' THEN 40
    WHEN 'plats' THEN 50
    WHEN 'defi-express' THEN 60
    ELSE 100
  END,
  "accentColor" = CASE "code"
    WHEN 'quiz-ivoirien' THEN '#17623C'
    WHEN 'expressions' THEN '#9B4B21'
    WHEN 'proverbes' THEN '#674576'
    WHEN 'qui-suis-je' THEN '#31536A'
    WHEN 'plats' THEN '#715008'
    WHEN 'defi-express' THEN '#924533'
    ELSE '#17623C'
  END,
  "artworkKey" = CASE "code"
    WHEN 'quiz-ivoirien' THEN 'culture'
    WHEN 'expressions' THEN 'expressions'
    WHEN 'proverbes' THEN 'proverb'
    WHEN 'qui-suis-je' THEN 'portrait'
    WHEN 'plats' THEN 'dish'
    WHEN 'defi-express' THEN 'express'
    ELSE 'generic'
  END,
  "requiresMedia" = ("code" = 'plats');
