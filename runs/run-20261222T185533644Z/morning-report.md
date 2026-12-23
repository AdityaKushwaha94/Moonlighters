# Night Janitor: morning report

- Run: run-20261222T185533644Z
- Target: ~/night-shift/target-work/mealie-yogesh at 210623eec28c25e32cde9381ddffc55d18bc6281
- From 23 Dec, 12:25 AM to 23 Dec, 8:27 AM IST
- Duration: 8 h 2 min
- Ended: run.finished, stopped by shift-ended

## At a glance

- Merged: 149
- Saved by the Skeptic: 381
- Skipped at other checks: 170
- Undone: 32
- Still queued: 22
- Reported for a human: 299

## Merged

| Chore | Where | Symbol | Pull request | Commit | Tirion s | Tests s | Judged |
| --- | --- | --- | --- | --- | --- | --- | --- |
| unused-code | mealie/routes/admin/admin_maintenance.py:55-62 | tail_log | [#1](https://github.com/YOGESH256/mealie/pull/1) | dae9d41 | 12.229 | 174.684 | quality gate OK, 0 new issues, pull request #1 |
| unused-code | mealie/pkgs/img/minify.py:63-66 | get_image_sizes | [#2](https://github.com/YOGESH256/mealie/pull/2) | 1411094 | 15.164 | 130.568 | quality gate OK, 0 new issues, pull request #2 |
| unused-code | mealie/repos/repository_recipes.py:526-535 | get_random | [#3](https://github.com/YOGESH256/mealie/pull/3) | 354f33a | 9.824 | 85.637 | quality gate OK, 0 new issues, pull request #3 |
| unused-code | mealie/services/backups_v2/alchemy_exporter.py:160-177 | dump_schema | [#4](https://github.com/YOGESH256/mealie/pull/4) | 3c5222d | 10.136 | 72.145 | quality gate OK, 0 new issues, pull request #4 |
| unused-code | mealie/services/scraper/scraped_extras.py:9-10 | NoContextException | [#5](https://github.com/YOGESH256/mealie/pull/5) | 5bba457 | 8.347 | 72.616 | quality gate OK, 0 new issues, pull request #5 |
| unused-code | mealie/core/dependencies/dependencies.py:35-63 | is_logged_in | [#6](https://github.com/YOGESH256/mealie/pull/6) | d096b02 | 12.292 | 73.471 | quality gate OK, 0 new issues, pull request #6 |
| lint | mealie/scripts/reprocess_images.py:70-70 |  | [#7](https://github.com/YOGESH256/mealie/pull/7) | b0a936c | 8.429 | 67.965 | quality gate OK, 0 new issues, pull request #7 |
| lint | mealie/db/fixes/fix_group_with_no_name.py:12-15 |  | [#8](https://github.com/YOGESH256/mealie/pull/8) | ed42848 | 7.888 | 70.57 | quality gate OK, 0 new issues, pull request #8 |
| lint | mealie/middleware/locale_context.py:22-22 |  | [#9](https://github.com/YOGESH256/mealie/pull/9) | f202fa9 | 8.163 | 67.266 | quality gate OK, 0 new issues, pull request #9 |
| lint | mealie/repos/repository_foods.py:30-30 |  | [#10](https://github.com/YOGESH256/mealie/pull/10) | 893cf71 | 8.533 | 65.463 | quality gate OK, 0 new issues, pull request #10 |

... and 139 more

## Saved by the Skeptic

### By the model

| File | Symbol | Reason |
| --- | --- | --- |
| mealie/services/event_bus_service/event_bus_service.py | EventSource | unsafe: The evidence only shows hits within the target file itself, not the whole codebase, so there's no proof EventSource is unused elsewhere (e.g., imports or string-built references). |
| mealie/services/event_bus_service/event_types.py | EventShoppingListItemData | unsafe: Its name follows the Event{document_type}Data convention, so it may be constructed dynamically from EventDocumentType.shopping_list_item (e.g., via getattr or f-strings) by the event bus publisher, which a text search would miss. |
| mealie/schema/recipe/recipe_organizers.py | model_post_init | unsafe: model_post_init is a Pydantic framework hook invoked automatically on model initialization; deleting it would break automatic slug generation from name for these organizer models. |
| mealie/db/models/_model_utils/guid.py | load_dialect_impl | unsafe: load_dialect_impl is a SQLAlchemy TypeDecorator framework hook invoked by SQLAlchemy itself to select the dialect-specific implementation; deleting it would break the GUID type on both PostgreSQL and other backends. |
| mealie/db/models/_model_utils/guid.py | sort_key_function | unsafe: sort_key_function matches a SQLAlchemy TypeEngine hook used to derive sortable keys for in-memory sorting of values, so it can be invoked by the framework without any direct reference in the codebase. |
| mealie/db/models/_model_utils/guid.py | load_dialect_impl | unsafe: load_dialect_impl is a SQLAlchemy TypeDecorator framework hook invoked by the engine during table creation/dialect handling; deleting it breaks PostgreSQL UUID vs CHAR(32) selection. |
| mealie/db/models/_model_utils/guid.py | sort_key_function | unsafe: sort_key_function is an optional SQLAlchemy TypeDecorator hook invoked by the framework (used for ORDER BY sorting of the custom type), so it is alive without any direct call sites. |

### By a rule

| Rule | Count | Example |
| --- | --- | --- |
| decorator | 327 | rule decorator: ScheduledFunc is registered by @dataclass(slots=True) |
| dunder | 1 | rule dunder: __class_getitem__ is a special method |
| export | 3 | rule export: RecipeCommentRoutes is exported from mealie/routes/comments/__init__.py |
| reference | 13 | rule reference: safe_scrape_html appears at mealie/services/scraper/scraper_strategies.py:34 |

### Not judged

| Chore | Count |
| --- | --- |
| commented-code | 28 |

### Other reasons

- unused-code:mealie/services/analytics/service_analytics.py:17: error: fetch failed
- unused-code:mealie/services/urls/url_constructors.py:34: error: fetch failed

## Skipped at other checks

| Step | Count | Example reason |
| --- | --- | --- |
| allowed | 50 | dev/scripts/all_recipes_stress_test.py matches blocked rule dev/ |
| found | 120 | vulture no longer reports mealie/routes/admin/admin_maintenance.py:65-121 |

## Undone

| Item | Step | Reason |
| --- | --- | --- |
| unused-code:mealie/services/analytics/service_analytics.py:9 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/pkgs/img/minify.py:39 | proven | tests failed: tests/unit_tests/core/security/auth_cache/test_auth_cache.py::test_concurrent_access |
| unused-code:mealie/schema/_mealie/datetime_parse.py:109 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/services/scheduler/tasks/purge_group_exports.py:37 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/services/urls/url_constructors.py:19 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/core/dependencies/dependencies.py:199 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/services/recipe/recipe_data_service.py:80 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got; undo also failed: fetch failed |
| unused-code:mealie/repos/repository_generic.py:302 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| unused-code:mealie/schema/_mealie/mealie_model.py:216 | proven | uv run failed: to parse `pyproject.toml` during settings discovery:   TOML parse error at line 209, column 17       \|   209 \| exclude-newer = "5 days"       \|                 ^^^^^^^^   failed to parse year in date "5 days": failed to parse "5 da" as year (a four digit integer): invalid digit, expected 0-9 but got |
| lint:mealie/services/recipe/recipe_service.py:568 | in-bounds | nothing changed |

... and 22 more

## Ran unattended

- Heartbeats: 483
- Longest gap between two events: 60 s
- Process starts: 1
- Resumes: 0
- Damaged log lines: 0

## SonarQube

| Metric | Before | After |
| --- | --- | --- |
| Bugs | 144 | not measured |
| Vulnerabilities | 34 | not measured |
| Code smells | 93 | not measured |
| Duplicated lines | 2.0 % | not measured |

149 of 149 merged pull requests passed the quality gate.

## Needs you

### sonar-finding (271)

| Severity | Rule | Where | Message |
| --- | --- | --- | --- |
| BLOCKER | css:S9424 | frontend/app/components/Domain/Recipe/RecipeActionMenu.vue:188 | Unknown value "," for property "flex" |
| BLOCKER | css:S9424 | frontend/app/components/Domain/Recipe/RecipePrintView.vue:15 | Unknown value "50" for property "min-height" |
| BLOCKER | typescript:S2970 | frontend/app/composables/shopping-list-page/sub-composables/__tests__/use-shopping-list-item-actions.test.ts:52 | Complete this assertion; 'expect' doesn't assert anything by itself. |
| BLOCKER | python:S8392 | mealie/app.py:176 | Avoid binding the application to all network interfaces. |
| BLOCKER | secrets:S8215 | mealie/core/security/providers/credentials_provider.py:63 | Make sure this bcrypt password hash gets revoked, changed, and removed from the code. |
| BLOCKER | python:S1845 | mealie/core/settings/settings.py:210 | Rename method "allowed_iframe_hosts" to prevent any misunderstanding/clash with field "ALLOWED_IFRAME_HOSTS" defined on line 203 |
| BLOCKER | python:S1845 | mealie/core/settings/settings.py:226 | Rename method "http_allow_list" to prevent any misunderstanding/clash with field "HTTP_ALLOW_LIST" defined on line 216 |
| BLOCKER | python:S1845 | mealie/core/settings/settings.py:230 | Rename method "http_disallow_list" to prevent any misunderstanding/clash with field "HTTP_DISALLOW_LIST" defined on line 221 |
| BLOCKER | python:S1845 | mealie/core/settings/settings.py:239 | Rename method "apprise_allowed_schemas" to prevent any misunderstanding/clash with field "APPRISE_ALLOWED_SCHEMAS" defined on line 233 |
| BLOCKER | python:S8413 | mealie/routes/_base/controller.py:165 | Define the prefix in the "APIRouter" constructor instead of in "include_router()". |

... and 261 more

### skipped-test (14)

- tests/integration_tests/user_recipe_tests/test_recipe_bulk_import.py:18: @pytest.mark.skip("Long Running Scraper")
- tests/integration_tests/user_recipe_tests/test_recipe_crud.py:2145: @pytest.mark.skipif(
- tests/integration_tests/user_tests/test_user_login.py:263: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:284: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:292: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:313: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:321: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:347: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:374: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
- tests/integration_tests/user_tests/test_user_login.py:400: @pytest.mark.skipif(not os.environ.get("GITHUB_ACTIONS", False), reason="requires ldap service in github actions")
... and 4 more

### todo-note (14)

- mealie/routes/households/controller_group_notifications.py:111: 2026-12-22 #  TODO: properly re-implement this with new event listeners
- mealie/routes/households/controller_shopping_lists.py:278: 2026-12-22 # TODO: remove this function in the future
- mealie/routes/recipe/bulk_actions.py:51: 2026-12-22 # TODO Should these actions return some success response?
- mealie/routes/recipe/bulk_actions.py:72: 2026-12-22 # TODO: this route should be migrated to the standard recipe controller
- mealie/schema/recipe/request_helpers.py:3: 2026-12-22 # TODO: Should these exist?!?!?!?!?
- mealie/services/migrations/nextcloud.py:31: 2026-12-22 try:  # TODO: There's got to be a better way to do this.
- mealie/services/migrations/utils/migration_helpers.py:110: 2026-12-22 def glob_walker(directory: Path, glob_str: str, return_parent=True) -> list[Path]:  # TODO:
- mealie/services/openai/transcription.py:46: 2026-12-22 # TODO: is there a better way to parse subtitles that's more efficient?
- mealie/services/parser_services/brute/process.py:147: 2026-12-22 # TODO Refactor to expect BFP to be returned instead of Tuple
- mealie/services/parser_services/ingredient_parser.py:262: 2026-12-22 # TODO: handle extra amounts when we add support for them
... and 4 more

## Planner

- Chosen by the Planner: 707
- Fell back to the fixed order: 25
