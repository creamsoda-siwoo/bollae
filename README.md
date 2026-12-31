# 돌아볼래

2026년을 돌아보고 공유하고, 2027년 목표를 적는 사이트.

- 빌드 없는 정적 사이트: `python3 -m http.server`로 실행
- DB: Supabase `freedom` 프로젝트의 `yr_books`, `yr_goals` (`supabase/migrations`)
- 로그인 대신 브라우저가 만든 무작위 키를 쓰고, DB에는 해시만 저장. 테이블 직접 접근은 막혀 있고 `yr_load`, `yr_save`, `yr_shared`, `yr_delete` 함수로만 접근
