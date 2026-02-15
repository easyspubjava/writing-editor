# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요
노트북(폴더) 기반 글쓰기 에디터. Vanilla HTML/CSS/JS + Quill.js로 구성된 정적 웹 앱.

## 명령어
- `npm start` 또는 `open index.html` — 브라우저에서 앱 실행

## 아키텍처

**정적 웹 앱 (서버 불필요)**
- `index.html` — 앱 UI 마크업. Quill.js를 CDN에서 로드
- `styles.css` — 전체 스타일. 3컬럼 레이아웃 (폴더 | 글 목록 | 에디터)
- `app.js` — 앱 전체 로직

**데이터 모델 (localStorage)**
- 폴더: 키 `writing-editor-folders`, 구조 `{ id, name, createdAt }`
- 글: 키 `writing-editor-entries-v2`, 구조 `{ id, folderId, title, content(Quill Delta JSON), createdAt, updatedAt }`
- 자동 저장: 텍스트 변경 후 1초 debounce

**UI 구조 (3컬럼)**
- 좌측 사이드바 (220px): 노트북(폴더) 목록 — 생성/이름변경/삭제 (우클릭 컨텍스트 메뉴)
- 중간 패널 (260px): 선택된 폴더의 글 목록 — 생성/이름변경/삭제
- 우측 에디터: Quill 리치 텍스트 에디터 + 제목 입력 + 상태바 (글자 수/저장 상태)
- 상단 바: 앱 타이틀 + 검색

**핵심 함수 (app.js)**
- `loadFolders()` / `saveFolders()` — 폴더 CRUD
- `loadEntries()` / `saveEntries()` — 글 CRUD
- `selectFolder(id)` — 폴더 선택 → 글 목록 렌더링
- `selectEntry(id)` — 글 선택 → 에디터에 로드
- `showContextMenu()` / `handleContextAction()` — 우클릭 이름변경/삭제
