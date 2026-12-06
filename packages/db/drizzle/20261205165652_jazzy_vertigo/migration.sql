CREATE TYPE "asset_status" AS ENUM('failed', 'pending', 'processing', 'ready', 'uploaded', 'validating');--> statement-breakpoint
CREATE TYPE "asset_type" AS ENUM('audio', 'channel_avatar', 'subtitle', 'video', 'video_thumbnail');--> statement-breakpoint
CREATE TYPE "video_processing_attempt_status" AS ENUM('failed', 'running', 'succeeded');--> statement-breakpoint
CREATE TYPE "video_visiblity" AS ENUM('draft', 'public', 'unlisted', 'private');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asset" (
	"id" uuid PRIMARY KEY,
	"owner_user_id" text NOT NULL,
	"mime_type" text NOT NULL,
	"declare_size_bytes" numeric NOT NULL,
	"actual_size_bytes" numeric,
	"etag" text,
	"type" "asset_type" NOT NULL,
	"status" "asset_status" DEFAULT 'pending'::"asset_status" NOT NULL,
	"variants" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"upload_expires_at" timestamp NOT NULL,
	"key" text NOT NULL,
	"original_storage_key_deleted_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channel" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"alias" text NOT NULL UNIQUE,
	"current_avatar_asset_id" uuid,
	"pending_avatar_asset_id" uuid,
	"default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jwks" (
	"id" text PRIMARY KEY,
	"public_key" text NOT NULL,
	"private_key" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"expires_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video" (
	"id" uuid PRIMARY KEY,
	"channel_id" uuid NOT NULL,
	"source_video_asset_id" uuid NOT NULL,
	"current_thumbnail_asset_id" uuid,
	"pending_thumbnail_asset_id" uuid,
	"current_playback_id" uuid,
	"latest_processing_attempt_id" uuid,
	"title" text NOT NULL,
	"description" text,
	"visibility" "video_visiblity" DEFAULT 'draft'::"video_visiblity" NOT NULL,
	"duration" numeric,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"published_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_playback" (
	"id" uuid PRIMARY KEY,
	"attempt_id" uuid NOT NULL UNIQUE,
	"hls_master_key" text NOT NULL,
	"dash_manifest_key" text NOT NULL,
	"storyboard_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"renditions" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_processing_attempt" (
	"id" uuid PRIMARY KEY,
	"asset_id" uuid NOT NULL,
	"attempt_number" smallint NOT NULL,
	"execution_id" text NOT NULL,
	"status" "video_processing_attempt_status" DEFAULT 'running'::"video_processing_attempt_status" NOT NULL,
	"processing_version" integer DEFAULT 1 NOT NULL,
	"retrable" boolean,
	"failure_message" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "video_processing_attempt_assetIdAndExecutionIdAndAttemptNumber_unique" UNIQUE("asset_id","attempt_number","execution_id")
);
--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" ("user_id");--> statement-breakpoint
CREATE INDEX "asset_ownerUserId_idx" ON "asset" ("owner_user_id");--> statement-breakpoint
CREATE INDEX "channel_userId_idx" ON "channel" ("user_id");--> statement-breakpoint
CREATE INDEX "channel_currentAvatarAssetId_idx" ON "channel" ("current_avatar_asset_id");--> statement-breakpoint
CREATE INDEX "channel_pendingAvatarAssetId_idx" ON "channel" ("pending_avatar_asset_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");--> statement-breakpoint
CREATE INDEX "video_channelId_idx" ON "video" ("channel_id");--> statement-breakpoint
CREATE INDEX "video_sourceVideoAssetId_idx" ON "video" ("source_video_asset_id");--> statement-breakpoint
CREATE INDEX "video_currentThumbnailAssetId_idx" ON "video" ("current_thumbnail_asset_id");--> statement-breakpoint
CREATE INDEX "video_currentPlaybackId_idx" ON "video" ("current_playback_id");--> statement-breakpoint
CREATE INDEX "video_latestProcessingAttemptId_idx" ON "video" ("latest_processing_attempt_id");--> statement-breakpoint
CREATE INDEX "video_playback_attemptId_idx" ON "video_playback" ("attempt_id");--> statement-breakpoint
CREATE INDEX "video_attempt_assetId_idx" ON "video_processing_attempt" ("asset_id");--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "asset" ADD CONSTRAINT "asset_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "channel" ADD CONSTRAINT "channel_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id");--> statement-breakpoint
ALTER TABLE "channel" ADD CONSTRAINT "channel_current_avatar_asset_id_asset_id_fkey" FOREIGN KEY ("current_avatar_asset_id") REFERENCES "asset"("id");--> statement-breakpoint
ALTER TABLE "channel" ADD CONSTRAINT "channel_pending_avatar_asset_id_asset_id_fkey" FOREIGN KEY ("pending_avatar_asset_id") REFERENCES "asset"("id");--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_channel_id_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channel"("id");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_source_video_asset_id_asset_id_fkey" FOREIGN KEY ("source_video_asset_id") REFERENCES "asset"("id");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_current_thumbnail_asset_id_asset_id_fkey" FOREIGN KEY ("current_thumbnail_asset_id") REFERENCES "asset"("id");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_pending_thumbnail_asset_id_asset_id_fkey" FOREIGN KEY ("pending_thumbnail_asset_id") REFERENCES "asset"("id");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_current_playback_id_video_playback_id_fkey" FOREIGN KEY ("current_playback_id") REFERENCES "video_playback"("id");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_Gc8yPaLb6TgP_fkey" FOREIGN KEY ("latest_processing_attempt_id") REFERENCES "video_processing_attempt"("id");--> statement-breakpoint
ALTER TABLE "video_playback" ADD CONSTRAINT "video_playback_attempt_id_video_processing_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "video_processing_attempt"("id");--> statement-breakpoint
ALTER TABLE "video_processing_attempt" ADD CONSTRAINT "video_processing_attempt_asset_id_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "asset"("id");