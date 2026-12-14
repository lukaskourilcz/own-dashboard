import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TIP_GROUPS } from "@/lib/ig-tips";

const migrationsDir = new URL("../../supabase/migrations/", import.meta.url);
const migrationFiles = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();
const read = (file: string) => readFileSync(new URL(file, migrationsDir), "utf8");
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
const guide = readFileSync(new URL("../../docs/migration-guide.md", import.meta.url), "utf8");

/** SQL without `--` comments, so a contract never matches its own explanation. */
const code = (file: string) => read(file).replace(/--[^\n]*/g, "");

describe("migration files", () => {
  it("carry unique fourteen-digit versions", () => {
    const versions = migrationFiles.map((file) => file.slice(0, 14));
    for (const file of migrationFiles) expect(file, file).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("are all listed in the README, in the order they run", () => {
    const listed = [...readme.matchAll(/^\d+\. `(\d{14}_[a-z0-9_]+\.sql)`/gm)].map((match) => match[1]);
    expect(listed).toEqual(migrationFiles);
  });

  it("from the freelance set on each have an entry in the migration guide", () => {
    for (const file of migrationFiles.filter((name) => name >= "20260911102058")) {
      expect(guide.includes(file), file).toBe(true);
    }
  });

  it("keep the 2026-09-16 files under the versions production recorded", () => {
    // Applied to production before the code reached main; a different version
    // would make `supabase db push` treat them as pending or missing.
    expect(migrationFiles.filter((file) => file.startsWith("202609161") || file.startsWith("202609160"))).toEqual([
      "20260916094243_portfolio_works_competition_finance.sql",
      "20260916125652_organization_registry_verification.sql",
      "20260916125708_subscription_amount_confirmation.sql",
      "20260916125718_invoice_payment_matching.sql",
      "20260916125742_transaction_rules.sql",
      "20260916135326_cron_heartbeats.sql",
      "20260916141348_job_application_contacts.sql",
      "20260916141837_bank_provider_abstraction.sql",
      "20260916195556_link_project_references.sql",
    ]);
  });

  it("list every version production recorded through 2026-10-21, and nothing older that production lacks", () => {
    // Production's supabase_migrations.schema_migrations from 20261013 on, read on 2026-10-22. A
    // missing version makes `supabase db push` refuse; an extra older one would be pushed out of order.
    const production = [
      "20261013193104", "20261013193105", "20261013193106", "20261013193107", "20261013193108", "20261013193131",
      "20261013193132", "20261013193134", "20261013193136", "20261015234547", "20261021122104", "20261021122220",
      "20261021122330", "20261021122453", "20261021122551", "20261021123547", "20261021124058", "20261021124144",
      "20261021124400", "20261021124438", "20261021124628", "20261021124651", "20261021124706", "20261021124712",
      "20261021125123",
    ];
    const versions = migrationFiles.map((file) => file.slice(0, 14));
    expect(versions.filter((version) => version >= "20261013" && version <= "20261021999999")).toEqual(production);
  });

  it("leave the scheduler retention to its own pending file", () => {
    const applied = ["20261021124400_marketing_scheduler.sql", "20261021124438_marketing_scheduler_functions.sql", "20261021124628_marketing_scheduler_cron.sql"];
    for (const file of applied) expect(code(file), file).not.toMatch(/prune/);
    const retention = code("20261022000000_marketing_scheduler_retention.sql");
    expect(retention).toMatch(/create or replace function public\.marketing_scheduler_prune_ticks/);
    expect(retention).toMatch(/cron\.schedule\('marketing-cron-history-prune'/);
  });
});

describe("2026-09-25 integration migrations", () => {
  it("check a project's parent against the row being written", () => {
    const sql = code("20260925200000_fix_project_parent_policies.sql");
    expect(sql.match(/create policy "projects (insert|update) own"/g)).toHaveLength(2);
    // The 2026-09-16 form: unqualified parent_id binds to the inner row.
    expect(sql).not.toMatch(/parent\.id = parent_id/);
    expect(sql.match(/parent\.id = projects\.parent_id/g)).toHaveLength(2);
    expect(sql).toMatch(/parent_id <> id/);
    expect(sql.match(/o\.id = projects\.organization_id/g)).toHaveLength(2);
  });

  it("drop projects.scope and nothing else", () => {
    const sql = code("20260925200100_project_engagement_replaces_scope.sql");
    expect(sql).toMatch(/alter table public\.projects drop column if exists scope;/);
    expect(sql).not.toMatch(/update public\.projects/i);
    expect(sql.match(/drop /gi)).toHaveLength(1);
  });

  it("refuse to drop the link references while they hold data", () => {
    const sql = code("20260925200300_drop_link_project_references.sql");
    const guard = sql.indexOf("raise exception");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(sql.indexOf("drop table if exists public.ai_link_projects"));
    expect(guard).toBeLessThan(sql.indexOf("drop column if exists video_url"));
    expect(sql).toMatch(/to_regclass\('public\.ai_link_projects'\)/);
  });
});

describe("IG TIPS migration", () => {
  const sql = code("20260926140000_ig_tips.sql");

  it("adds only two nullable ai_links columns and their checks", () => {
    expect(sql).toMatch(/add column if not exists tip_group text,/);
    expect(sql).toMatch(/add column if not exists tip_summary text;/);
    expect(sql).not.toMatch(/not null/i);
    expect(sql).not.toMatch(/\b(update|insert|delete)\s/i);
    expect(sql).not.toMatch(/create (table|policy|function)|grant |alter policy/i);
    expect(sql).toMatch(/char_length\(tip_summary\) <= 2000/);
  });

  it("allows exactly the groups the IG TIPS page shows", () => {
    const listed = /tip_group in \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    const groups = [...listed.matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
    expect(groups).toEqual([...TIP_GROUPS]);
  });
});

describe("SECURITY DEFINER functions", () => {
  // Supabase's default privileges grant EXECUTE on every new function in
  // public directly to anon, authenticated and service_role. A revoke from
  // PUBLIC alone leaves those grants, which is how purge_old_cron_runs() stayed
  // callable by anyone until 20260925210000.
  const definers = migrationFiles.flatMap((file) =>
    [...code(file).matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(([\s\S]*?)\bas\s+\$/gi)]
      .filter((match) => /\bsecurity\s+definer\b/i.test(match[2]))
      .map((match) => ({ file, name: match[1] })),
  );

  it("are found in the migrations", () => {
    expect(definers.map((d) => d.name)).toEqual(
      expect.arrayContaining(["purge_old_cron_runs", "audit_freelance_opportunity"]),
    );
  });

  it("are revoked from anon and authenticated by the same or a later migration", () => {
    for (const { file, name } of definers) {
      const revoked = new Set<string>();
      for (const later of migrationFiles.filter((other) => other >= file)) {
        const revokes = code(later).matchAll(
          new RegExp(`revoke\\s+(?:all|execute)\\s+on\\s+function\\s+public\\.${name}\\b[^;]*?\\bfrom\\b([^;]*);`, "gi"),
        );
        for (const revoke of revokes) {
          for (const role of revoke[1].split(",")) revoked.add(role.trim().toLowerCase());
        }
      }
      expect([...revoked], `${name} (${file})`).toEqual(
        expect.arrayContaining(["anon", "authenticated"]),
      );
    }
  });
});

describe("2026-10-23 DNESKAi topics (#150)", () => {
  const sql = code("20261023100000_dneskai_topics.sql");
  it("keeps the topics table own-read with no direct owner writes", () => {
    expect(sql).toMatch(/revoke all on public\.marketing_dneskai_topics from public,anon,authenticated;/);
    expect(sql).toMatch(/grant select on public\.marketing_dneskai_topics to authenticated;/);
    expect(sql).not.toMatch(/grant (insert|update|delete|all) on public\.marketing_dneskai_topics to authenticated/);
    expect(sql).toMatch(/create policy owner_read on public\.marketing_dneskai_topics for select to authenticated using \(\(select auth\.uid\(\)\)=user_id\)/);
  });
  it("gives the owner actions to authenticated only, scoped by auth.uid()", () => {
    for (const fn of ["marketing_dneskai_topic_decide", "marketing_dneskai_topic_edit", "marketing_dneskai_topic_create"]) {
      expect(sql, fn).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to authenticated;`));
    }
    expect(sql.match(/v_owner uuid:=\(select auth\.uid\(\)\)/g)).toHaveLength(3);
  });
});

describe("2026-10-23 DNESKAi comment replies (#160)", () => {
  const sql = code("20261023120000_dneskai_comment_replies.sql");
  it("keeps both tables own-read with service-role writes and one reply per comment", () => {
    for (const table of ["marketing_instagram_comment_replies", "marketing_instagram_comment_checks"]) {
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${table} from public,anon,authenticated;`));
      expect(sql).toMatch(new RegExp(`grant select on public\\.${table} to authenticated;`));
      expect(sql).not.toMatch(new RegExp(`grant (insert|update|delete|all)[^;]* on public\\.${table} to authenticated`));
      expect(sql).toMatch(new RegExp(`create policy owner_read on public\\.${table} for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\)=user_id\\)`));
    }
    expect(sql).toMatch(/comment_id text not null unique/);
    expect(sql).not.toMatch(/username|commenter|comment_text/i);
    expect(sql).toMatch(/add column engagement_enabled boolean not null default false/);
    expect(guide).toMatch(/DNESKAi comment replies, 23 October 2026 \(unapplied\)/);
  });
});

describe("2026-10-23 DNESKAi Reels migrations (#163)", () => {
  it("keep the reel bucket private and MP4-only, documented as unapplied", () => {
    const sql = code("20261023130000_dneskai_reel_bucket.sql");
    expect(sql).toMatch(/values\('marketing-reels','marketing-reels',false,67108864,array\['video\/mp4'\]\)/);
    expect(sql).not.toMatch(/public=true/);
    expect(sql.match(/as restrictive/g)).toHaveLength(5);
    expect(guide).toMatch(/20261023130000_dneskai_reel_bucket\.sql[\s\S]*unapplied|DNESKAi Reel bucket, 23 October 2026 \(unapplied\)/);
  });

  it("keep the audio library own-only with service-role writes (#164)", () => {
    const sql = code("20261023130100_dneskai_audio_tracks.sql");
    expect(sql).toMatch(/values\('marketing-audio','marketing-audio',false,20971520,/);
    expect(sql).toMatch(/revoke all on public\.marketing_audio_tracks from public,anon,authenticated/);
    expect(sql).toMatch(/grant select on public\.marketing_audio_tracks to authenticated/);
    expect(sql).not.toMatch(/grant (insert|update|delete|all) on public\.marketing_audio_tracks to authenticated/);
    expect(guide).toMatch(/DNESKAi audio library, 23 October 2026 \(unapplied\)/);
  });

  it("keep the trending audio list own-only with service-role writes (#167)", () => {
    const sql = code("20261023130200_dneskai_audio_trends.sql");
    expect(sql).toMatch(/create table public\.marketing_audio_trends/);
    expect(sql).toMatch(/revoke all on public\.marketing_audio_trends from public,anon,authenticated/);
    expect(sql).not.toMatch(/grant (insert|update|delete|all) on public\.marketing_audio_trends to authenticated/);
    expect(guide).toMatch(/DNESKAi trending audio, 23 October 2026 \(unapplied\)/);
  });
});

describe("2026-10-23 DNESKAi topic spend (#152)", () => {
  const sql = code("20261023100100_dneskai_topic_spend.sql");
  it("keeps the ledger service-only and counts topic model calls in the generation ceiling", () => {
    expect(sql).toMatch(/revoke all on marketing_private\.dneskai_topic_spend from public,anon,authenticated,service_role;/);
    for (const fn of ["marketing_reserve_dneskai_topic_spend", "marketing_settle_dneskai_topic_spend", "marketing_dneskai_topic_spent"]) {
      expect(sql, fn).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`));
      expect(sql, fn).not.toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to authenticated`));
    }
    expect(sql).toMatch(/create or replace function public\.marketing_dneskai_generation_spent/);
    expect(sql).toMatch(/\+public\.marketing_dneskai_topic_spent\(p_owner,array\['classify','title'\]\)/);
    expect(guide).toMatch(/20261023100100_dneskai_topic_spend\.sql/);
  });
});

describe("2026-10-23 DNESKAi sources table (#174)", () => {
  const sql = code("20261023110000_dneskai_sources_table.sql");
  it("keeps the sources own-read with owner writes only through the three functions", () => {
    expect(sql).toMatch(/revoke all on public\.marketing_dneskai_sources from public,anon,authenticated;/);
    expect(sql).toMatch(/grant select on public\.marketing_dneskai_sources to authenticated;/);
    expect(sql).not.toMatch(/grant (insert|update|delete|all) on public\.marketing_dneskai_sources to authenticated/);
    expect(sql).toMatch(/create policy owner_read on public\.marketing_dneskai_sources for select to authenticated using \(\(select auth\.uid\(\)\)=user_id\)/);
    expect(sql).toMatch(/create trigger collection_ownership before insert or update on public\.marketing_dneskai_sources/);
    for (const name of ["marketing_dneskai_sources_seed", "marketing_dneskai_source_save", "marketing_dneskai_source_remove"]) {
      expect(sql).toMatch(new RegExp(`create function public\\.${name}\\([^)]*\\) returns \\w+ language plpgsql security definer set search_path=''`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to authenticated;`));
    }
  });
  it("seeds only an owner with no rows and caps a project at 120 sources", () => {
    expect(sql).toMatch(/if exists\(select 1 from public\.marketing_dneskai_sources where user_id=v_owner and project_id=p_project\) then return 0;/);
    expect(sql).toMatch(/>=120 then raise exception 'source limit'/);
  });
});

describe("2026-10-23 DNESKAi topic briefs (#155)", () => {
  it("keeps ranks 1 to 4 for the night and gives ranks above 4 only to a topic's brief", () => {
    const sql = code("20261023100200_dneskai_topic_briefs.sql");
    expect(sql).toMatch(/add column topic_id uuid references public\.marketing_dneskai_topics\(id\)/);
    expect(sql).toMatch(/check\(rank between 1 and 16 and \(rank<=4 or topic_id is not null\)\)/);
    expect(sql).not.toMatch(/create (or replace )?function/);
    expect(guide).toMatch(/20261023100200_dneskai_topic_briefs\.sql/);
  });
});

describe("2026-10-23 DNESKAi daily mix (#156)", () => {
  it("keeps the mix own-only, within the four times and with a time for every post", () => {
    const sql = code("20261023100300_dneskai_daily_mix.sql");
    expect(sql).toMatch(/slots <@ array\['08:00','12:30','17:00','20:00'\]/);
    expect(sql).toMatch(/check\(news_per_day\+education_per_day<=cardinality\(slots\)\)/);
    expect(sql.match(/\(select auth\.uid\(\)\)=user_id/g)?.length).toBeGreaterThanOrEqual(4);
    expect(guide).toMatch(/20261023100300_dneskai_daily_mix\.sql/);
  });
});

describe("2026-10-23 TikTok chart spend (#167)", () => {
  it("adds only the tiktok kind and keeps the other kinds' ceilings", () => {
    const sql = code("20261023130300_dneskai_tiktok_spend.sql");
    expect(sql).toMatch(/check\(kind in\('transcript','classify','title','tiktok'\)\)/);
    expect(sql).toMatch(/dneskai-tiktok-budget/);
    expect(sql).toMatch(/revoke all on function public\.marketing_dneskai_tiktok_bind\(uuid,uuid,text\) from public,anon,authenticated/);
    expect(guide).toMatch(/TikTok sound chart spend, 23 October 2026 \(unapplied\)/);
  });
});

describe("2026-12-13 Design studio carousels", () => {
  it("keeps carousels own-only and their photos private to the owner's folder", () => {
    const sql = code("20261213042759_design_carousels.sql");
    expect(sql).toMatch(/revoke all on public\.design_carousels from public, anon, authenticated/);
    expect(sql).toMatch(/alter table public\.design_carousels enable row level security/);
    for (const action of ["select", "insert", "update", "delete"]) expect(sql).toMatch(new RegExp(`design_carousels_${action}_own[^;]*\\(select auth\\.uid\\(\\)\\) = user_id`));
    expect(sql).toMatch(/values\('design-studio-photos','design-studio-photos',false,10485760,/);
    expect(sql).not.toMatch(/public=true/);
    expect(sql).toMatch(/design_studio_photos_anon_guard on storage\.objects as restrictive\s+for all to anon/);
    expect(sql).not.toMatch(/design_studio_photos_owner_update/);
    expect(guide).toMatch(/Design studio: text carousels \(13 December 2026\)/);
  });
});

describe("2026-12-13 Dev jobs offer fields", () => {
  it("only adds nullable columns and checks, and backfills null scores from the exact notes prefix", () => {
    const sql = code("20261213184229_saved_job_positions_offer_fields.sql");
    for (const column of ["match_score integer", "company_website text", "logo_url text", "dismissed_at timestamptz"]) expect(sql).toContain(`add column ${column}`);
    expect(sql).not.toMatch(/not null/);
    expect(sql).toMatch(/check \(match_score is null or match_score between 0 and 100\)/);
    expect(sql).toMatch(/company_website ~ '\^https\?:\/\//);
    expect(sql).toMatch(/logo_url ~ '\^\(https:\/\/\|data:image\//);
    expect(sql).toMatch(/where match_score is null\s+and notes ~ '\^\[0-9\]\{1,3\}% match\\\.'/);
    expect(sql).not.toMatch(/updated_at/);
    expect(sql).not.toMatch(/drop table|delete from|drop column|disable row level security|create policy|grant /i);
    expect(guide).toMatch(/Dev jobs: score, logo and dismissal on saved offers, 13 December 2026 \(unapplied\)/);
  });
});

describe("2026-12-13 Cover letters and CV versions", () => {
  it("adds two own-only tables, checks the linked offer's owner and copies or deletes nothing", () => {
    const sql = code("20261213205804_cover_letters_and_cv_versions.sql");
    for (const table of ["cover_letters", "cv_versions"]) {
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toMatch(new RegExp(`alter table public\\.${table} enable row level security`));
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${table} from public, anon, authenticated`));
      expect(sql).toMatch(new RegExp(`user_id uuid not null default auth\\.uid\\(\\) references auth\\.users`));
      for (const action of ["select", "insert", "update", "delete"]) expect(sql).toMatch(new RegExp(`${table}_${action}_own[^;]*\\(select auth\\.uid\\(\\)\\) = user_id`));
      expect(sql).toMatch(new RegExp(`create trigger ${table}_touch before insert or update on public\\.${table}`));
    }
    expect(sql).toMatch(/saved_position_id uuid references public\.saved_job_positions\(id\) on delete set null/);
    for (const action of ["insert", "update"]) expect(sql).toMatch(new RegExp(`cover_letters_${action}_own[^;]*exists \\(\\s*select 1 from public\\.saved_job_positions s where s\\.id = saved_position_id and s\\.user_id = \\(select auth\\.uid\\(\\)\\)`));
    expect(sql).toMatch(/language in \('en', 'cs'\)/);
    expect(sql).toMatch(/doc_url ~ '\^https:\/\/docs\\\.google\\\.com\/document\/d\/\[A-Za-z0-9_-\]\{20,\}\/'/);
    expect(sql).toMatch(/create unique index cv_versions_owner_role_language on public\.cv_versions \(user_id, lower\(btrim\(role\)\), language\)/);
    expect(sql).not.toMatch(/drop table|delete from|drop column|disable row level security|insert into|update public\./i);
    expect(guide).toMatch(/Cover letters and CV, 13 December 2026 \(unapplied\)/);
  });
});

describe("2026-12-14 Career applications on the Prague day", () => {
  it("redefines the two application functions with the Prague day and changes nothing else", () => {
    const file = "20261213235224_job_applications_prague_day.sql";
    const sql = code(file);
    expect(sql).toMatch(/create or replace function public\.record_job_application\(p_request_id uuid, p_saved_id uuid, p_payload jsonb\)\s+returns public\.job_applications language plpgsql security invoker set search_path = ''/);
    expect(sql).toMatch(/create or replace function public\.update_job_application_progress\(p_id uuid,p_status text,p_responded_on date,p_response_kind text,p_follow_up_at timestamptz,p_notes text\)\s+returns public\.job_applications language plpgsql security invoker set search_path = ''/);
    expect(sql.match(/today date\s*:=\s*\(now\(\) at time zone 'Europe\/Prague'\)::date/g)).toHaveLength(2);
    expect(sql).not.toMatch(/current_date/);
    expect(sql).toMatch(/revoke all on function public\.record_job_application\(uuid,uuid,jsonb\) from public,anon;\s*grant execute on function public\.record_job_application\(uuid,uuid,jsonb\) to authenticated;/);
    expect(sql).toMatch(/revoke all on function public\.update_job_application_progress\(uuid,text,date,text,timestamptz,text\) from public,anon;\s*grant execute on function public\.update_job_application_progress\(uuid,text,date,text,timestamptz,text\) to authenticated;/);
    expect(sql).not.toMatch(/security definer|drop |alter table|create table|create policy/i);
    expect(read(file)).toMatch(/SHIP ORDER: apply this migration before deploying the app/);
    expect(guide).toMatch(/Career applications on the Prague day, 14 December 2026 \(unapplied\)/);
  });
});

describe("2026-12-14 CV content", () => {
  it("adds the content column and both checks, makes only the link optional and adds an own-only bucket", () => {
    const sql = code("20261214144505_cv_versions_content.sql");
    expect(sql).toMatch(/alter table public\.cv_versions\s+add column content jsonb\s+constraint cv_versions_content_shape check \(content is null or \(\s*jsonb_typeof\(content\) = 'object'\s+and coalesce\(jsonb_typeof\(content->'schemaVersion'\) = 'number', false\)\s+and octet_length\(content::text\) <= 200000\)\)/);
    expect(sql).toMatch(/alter table public\.cv_versions alter column doc_url drop not null;/);
    expect(sql.match(/drop not null/g)).toHaveLength(1);
    expect(sql).toMatch(/add constraint cv_versions_link_or_content check \(doc_url is not null or content is not null\)/);
    expect(sql).toMatch(/values\('cv-assets','cv-assets',false,5242880,array\['image\/jpeg','image\/png'\]\)/);
    for (const policy of ["cv_assets_owner_read", "cv_assets_owner_insert"]) {
      expect(sql).toMatch(new RegExp(`${policy} on storage\\.objects[^;]*bucket_id='cv-assets' and \\(storage\\.foldername\\(name\\)\\)\\[1\\]=\\(select auth\\.uid\\(\\)\\)::text`));
    }
    expect(sql).toMatch(/cv_assets_owner_guard on storage\.objects as restrictive/);
    expect(sql).toMatch(/cv_assets_anon_guard on storage\.objects as restrictive\s+for all to anon using \(bucket_id<>'cv-assets'\)/);
    expect(sql).not.toMatch(/drop table|drop column|delete from|truncate|disable row level security|update public\.|for (update|delete) to/i);
    expect(guide).toMatch(/CV content, 14 December 2026 \(unapplied\)/);
  });
});
