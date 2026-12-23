# Night Janitor: morning report

- Run: run-20261222T195453739Z
- Target: ~/.../moonlighters/mealie at 01430442d9be05e7fe83afd348a385c9c28cbac0
- From 23 Dec, 1:24 AM to 23 Dec, 7:26 AM IST
- Duration: 6 h 2 min
- Ended: run.finished, stopped by shift-ended

## At a glance

- Merged: 90
- Saved by the Skeptic: 367
- Skipped at other checks: 82
- Undone: 4
- Still queued: 78
- Reported for a human: 301

## Merged

| Chore | Where | Symbol | Pull request | Commit | Tirion s | Tests s | Judged |
| --- | --- | --- | --- | --- | --- | --- | --- |
| unused-code | mealie/services/scheduler/tasks/purge_group_exports.py:37-50 | purge_excess_files | [#2](https://github.com/soumyadeep423/mealie/pull/2) | a0f29a9 | 14.985 | 85.606 | quality gate OK, 0 new issues, pull request #2 |
| unused-code | mealie/core/dependencies/dependencies.py:35-63 | is_logged_in | [#3](https://github.com/soumyadeep423/mealie/pull/3) | ce2ac83 | 16.969 | 81.485 | quality gate OK, 0 new issues, pull request #3 |
| unused-code | mealie/services/event_bus_service/event_types.py:142-145 | EventShoppingListItemData | [#4](https://github.com/soumyadeep423/mealie/pull/4) | fa77f21 | 10.876 | 79.975 | quality gate OK, 0 new issues, pull request #4 |
| lint | mealie/middleware/locale_context.py:22-22 |  | [#5](https://github.com/soumyadeep423/mealie/pull/5) | 08d9919 | 9.593 | 74.716 | quality gate OK, 0 new issues, pull request #5 |
| lint | mealie/repos/repository_foods.py:30-30 |  | [#6](https://github.com/soumyadeep423/mealie/pull/6) | 94e3583 | 9.363 | 67.17 | quality gate OK, 0 new issues, pull request #6 |
| lint | mealie/repos/repository_group.py:61-64 |  | [#7](https://github.com/soumyadeep423/mealie/pull/7) | e4e8abc | 10.239 | 66.897 | quality gate OK, 0 new issues, pull request #7 |
| lint | mealie/repos/repository_group.py:67-67 |  | [#8](https://github.com/soumyadeep423/mealie/pull/8) | cdb6716 | 9.392 | 64.371 | quality gate OK, 0 new issues, pull request #8 |
| lint | mealie/repos/repository_household.py:83-86 |  | [#9](https://github.com/soumyadeep423/mealie/pull/9) | be87af2 | 10.487 | 64.949 | quality gate OK, 0 new issues, pull request #9 |
| lint | mealie/repos/repository_household.py:89-89 |  | [#10](https://github.com/soumyadeep423/mealie/pull/10) | c27dd09 | 9.52 | 63.988 | quality gate OK, 0 new issues, pull request #10 |
| lint | mealie/routes/admin/admin_about.py:62-62 |  | [#11](https://github.com/soumyadeep423/mealie/pull/11) | dcb936f | 8.565 | 64.804 | quality gate OK, 0 new issues, pull request #11 |

... and 80 more

## Saved by the Skeptic

### By the model

| File | Symbol | Reason |
| --- | --- | --- |
| mealie/services/analytics/service_analytics.py | AnalyticsService | unsafe: No evidence of usage in codebase or indirect references. |
| mealie/services/analytics/service_analytics.py | calculate_analytics | unsafe: The function is defined but not directly called in the provided code, and no indirect references (e.g., callbacks, templates, tests) are evident. |
| mealie/pkgs/img/minify.py | get_image_sizes | unsafe: The function logs image size changes during minification, which may be used for debugging or monitoring. Without explicit usage evidence, deletion could remove valuable diagnostic information. |
| mealie/schema/_mealie/datetime_parse.py | parse_date | unsafe: parse_date is part of Pydantic's datetime parsing utilities likely used in schema validation, and indirect usage via framework callbacks or model fields could exist. |
| mealie/services/urls/url_constructors.py | shopping_list_url | unsafe: No direct or indirect references found, but function is part of URL constructors which may be used elsewhere. |
| mealie/services/urls/url_constructors.py | tool_url | unsafe: No evidence of usage in provided code or references; could be part of a larger system or template usage. |
| mealie/repos/repository_recipes.py | get_random | unsafe: The get_random method is used to fetch random recipes, which may be relied upon by features like recommendations or random recipe displays. |
| mealie/services/backups_v2/alchemy_exporter.py | dump_schema | unsafe: The dump_schema function is part of the database backup functionality and may be indirectly used by backup processes or tests. |
| mealie/services/event_bus_service/event_bus_service.py | EventSource | unsafe: EventSource is defined but not referenced elsewhere, indicating potential dead code. |
| mealie/services/scraper/scraped_extras.py | NoContextException | unsafe: The NoContextException class is defined but not used anywhere in the provided code or referenced elsewhere, indicating dead code. |

... and 9 more

### By a rule

| Rule | Count | Example |
| --- | --- | --- |
| decorator | 318 | rule decorator: ScheduledFunc is registered by @dataclass(slots=True) |
| dunder | 1 | rule dunder: __class_getitem__ is a special method |
| export | 3 | rule export: RecipeCommentRoutes is exported from mealie/routes/comments/__init__.py |
| reference | 12 | rule reference: safe_scrape_html appears at mealie/services/scraper/scraper_strategies.py:34 |

### Not judged

| Chore | Count |
| --- | --- |
| commented-code | 14 |

## Skipped at other checks

| Step | Count | Example reason |
| --- | --- | --- |
| allowed | 46 | dev/scripts/all_recipes_stress_test.py matches blocked rule dev/ |
| found | 36 | vulture no longer reports mealie/core/dependencies/dependencies.py:230-245 |

## Undone

| Item | Step | Reason |
| --- | --- | --- |
| lint:mealie/routes/media/media_user.py:23 | judged | judged error: fetch failed |
| lint:mealie/schema/_mealie/datetime_parse.py:162 | judged | judged error: fetch failed |
| lint:mealie/routes/recipe/recipe_crud_routes.py:178 | judged | judged error: fetch failed |
| lint:mealie/db/models/recipe/tag.py:4 | proven | uv run failed: mealie/db/models/recipe/tag.py:1:1: I001 [*] Import block is un-sorted or un-formatted Found 1 error. [*] 1 fixable with `--fix`. |

## Ran unattended

- Heartbeats: 362
- Longest gap between two events: 60 s
- Process starts: 1
- Resumes: 0
- Damaged log lines: 0

## SonarQube

| Metric | Before | After |
| --- | --- | --- |
| Bugs | 144 | not measured |
| Vulnerabilities | 36 | not measured |
| Code smells | 93 | not measured |
| Duplicated lines | 2.0 % | not measured |

90 of 90 merged pull requests passed the quality gate.

## Needs you

### sonar-finding (273)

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

... and 263 more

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

- mealie/routes/households/controller_group_notifications.py:111: 2022-08-27 #  TODO: properly re-implement this with new event listeners
- mealie/routes/households/controller_shopping_lists.py:278: 2025-02-27 # TODO: remove this function in the future
- mealie/routes/recipe/bulk_actions.py:51: 2022-05-21 # TODO Should these actions return some success response?
- mealie/routes/recipe/bulk_actions.py:72: 2025-12-23 # TODO: this route should be migrated to the standard recipe controller
- mealie/schema/recipe/request_helpers.py:3: 2021-08-28 # TODO: Should these exist?!?!?!?!?
- mealie/services/migrations/nextcloud.py:31: 2021-04-10 try:  # TODO: There's got to be a better way to do this.
- mealie/services/migrations/utils/migration_helpers.py:110: 2021-11-27 def glob_walker(directory: Path, glob_str: str, return_parent=True) -> list[Path]:  # TODO:
- mealie/services/openai/transcription.py:46: 2026-08-10 # TODO: is there a better way to parse subtitles that's more efficient?
- mealie/services/parser_services/brute/process.py:147: 2021-10-17 # TODO Refactor to expect BFP to be returned instead of Tuple
- mealie/services/parser_services/ingredient_parser.py:262: 2026-03-05 # TODO: handle extra amounts when we add support for them
... and 4 more

## Planner

- Chosen by the Planner: 0
- Fell back to the fixed order: 0
