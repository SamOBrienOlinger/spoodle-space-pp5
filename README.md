# SpoodleSpace · Frontend

A React social application for dog owners, with a feed, member profiles and dedicated dog-community content.

**React · JavaScript**

[UI preview — accounts and API disabled](https://samobrienolinger.github.io/spoodle-space-pp5/) · [Getting started](#getting-started) · [Data model](#entity-relationship-diagram) · [Repository guide](#repository-guide) · [Checks](#checks-and-review) · [Credits](#credits-and-reuse)

**Paired API:** [drf-spoodle-space](https://github.com/SamOBrienOlinger/drf-spoodle-space).

The Pages link opens an interface-only preview built from `main`. Browse sample posts, the dog hub and a member profile, or try the local post composer. The preview blocks API requests and provides no account forms. The features below describe the application when connected to its backend.

## What you can explore

- Registration and sign-in screens.
- Posts, comments, likes and member profiles.
- Dog-profile, dog-health and dog-danger pages.
- Paginated feeds and API-backed interaction.

## Using the project

1. Start the configured backend and frontend.
2. Browse the feed, then sign in to try account-based actions.
3. Create or edit a post, explore profiles, and check comment and like interactions.

> **Project notes:** These features require a compatible SpoodleSpace API. Configure the Axios base URL and matching backend origin/cookie settings before testing sign-in or data changes.

## Entity relationship diagram

This is the React app's view of the API data. Posts and comments use `profile_id` to link to their author's member profile. The My Dog hub reads three optional dog record IDs from the profile response. The backend resolves those IDs through the shared user account. [Post view](src/pages/posts/Post.js) · [Comment view](src/pages/comments/Comment.js) · [My Dog hub](src/pages/doghub/MyDogPage.js) · [Database diagrams](https://github.com/SamOBrienOlinger/drf-spoodle-space#entity-relationship-diagrams)

[![Profiles link to their posts and comments in the feed. A profile response can also point to dog profile, health and behaviour records.](docs/diagrams/spoodlespace-api-data-used-by-the-frontend.svg)](docs/diagrams/spoodlespace-api-data-used-by-the-frontend.svg)

## Getting started

Requires Git, Node.js `16.20.0` and npm `8.19.4`.

```bash
git clone https://github.com/SamOBrienOlinger/spoodle-space-pp5.git
cd spoodle-space-pp5
npm ci
```

The project retains its original Create React App toolchain. Match the declared Node/npm versions before investigating dependency conflicts; these instructions do not upgrade the dependency set.

### Run with a local API

1. In a separate terminal, follow the backend's [isolated local setup](https://github.com/SamOBrienOlinger/drf-spoodle-space#isolated-local-setup). Keep that server running at `http://localhost:8000`.
2. In this **local checkout only**, change the `baseURL` constant in [src/api/axiosDefaults.js](src/api/axiosDefaults.js) to the line below. All three Axios clients use that constant; keep their existing `withCredentials` settings.

```js
const baseURL = "http://localhost:8000/";
```

3. Start the frontend:

```bash
npm run start:dev
```

Open [localhost:3000](http://localhost:3000). Use `localhost` for both services, rather than mixing it with `127.0.0.1`, so their cookies use the same site. This direct-API route does not depend on the production proxy. The local URL change is development-only: restore the original `/api/` value before committing or publishing the frontend.

Configure your own development Cloudinary account as described in the backend README before reviewing registration, sign-in, a photo post and sign-out against your local database. The default backend storage is also used for profile-image URLs in authentication responses, so it is required even before you upload a file. The current create-post form sends an invalid image value when no file is selected; use a small valid image for its normal posting journey and record text-only submission as a known failure. These instructions are not a claim that a fresh browser login and posting test has passed.

### Understand the production proxy

The checked-in `baseURL` is `/api/`. [server.js](server.js) forwards that path to Django and serves the generated `build/` directory. `npm run start:dev` starts Create React App; it does **not** start this proxy, and there is no configured CRA proxy in this revision.

| Setting or command | Meaning |
| --- | --- |
| `npm run build` | Generate the frontend's `build/` directory. |
| `npm start` | Start `server.js` against an existing build. |
| `API_TARGET` | Full HTTPS origin of the backend you operate; otherwise the script defaults to `https://spoodlespace.herokuapp.com`. |
| `PORT` | Frontend server port; defaults to `3000`. |

The proxy currently calls `https.request`; an HTTP localhost `API_TARGET` is not supported by this implementation. Its default Heroku URL is a code default, not a verified working service. Production requires an HTTPS frontend, a reachable HTTPS API and matching Django host, origin and cookie settings.

## Repository guide

| Path | Purpose |
| --- | --- |
| [src/](src/) | Application components and client logic |
| [public/](public/) | Static files served with the app |
| [.github/workflows/](.github/workflows/) | Build, test or deployment workflows |
| [package.json](package.json) | Package dependencies and available commands |

## Checks and review

Use Node.js `16.20.0` and npm for the package commands below. Install the package dependencies first when the command uses a local build or test tool.

| Command | Purpose |
| --- | --- |
| `npm run build` | Create the configured application build |
| `npm test -- --watchAll=false` | Run the existing test suite |

For a manual review, follow registration, sign-in, photo-post creation, detail-page reload, editing, deletion and sign-out. Check keyboard navigation and narrow-screen layouts, and inspect the browser console for missing assets or failed requests.

### Known workflow findings · September 6, 2026

- The [Heroku frontend](https://spoodle-space-pp5.herokuapp.com) loaded the public feed, displayed sign-in/sign-up validation, and redirected an anonymous visitor away from post creation. Authenticated live posting and Cloudinary upload were not completed during this check.
- Opening a feed post produced a detail page with missing content and `/posts/undefined` links. [PostPage.js](src/pages/posts/PostPage.js) requests `/posts/${id}` without the API's trailing slash. Through the production proxy, `/api/posts/67` redirected to `/posts/67/` and returned frontend HTML; `/api/posts/67/` returned JSON. The detail request and proxy redirect handling need a runtime fix before this journey can pass.
- [PostCreateForm.js](src/pages/posts/PostCreateForm.js) always appends `imageInput.current.files[0]`. Without a file, the multipart image value becomes the string `undefined`; the local API rejected the equivalent request with HTTP 400. Omitting the image field entirely succeeded through the API.
- The checked-in `App.test.js` contains a test with its rendering and assertions commented out. A green result from that file does not verify login or posting.

Generate fresh results from the revision you are working on; historical test reports describe earlier runs.

## Deployment

The [Pages workflow](.github/workflows/pages-preview.yml) builds the triggering commit on `main` with `REACT_APP_PAGES_PREVIEW=true`. It adds static entry points for direct links and refreshes, and records the source commit in `preview-version.json`. The [API configuration](src/api/axiosDefaults.js) blocks requests in preview mode. Draft text stays in the visitor’s browser tab and photos are used locally while the composer is open. The historical auth and branding workflow runs verification only.

A full application deployment needs a host that runs the frontend proxy and a separately configured Django backend. Generate the frontend assets before starting the proxy, and verify authentication and media with your own environment before advertising a full-application URL.

## Credits and reuse

Created by Sam O'Brien-Olinger, building on Code Institute's [Moments project](https://github.com/Code-Institute-Solutions/moments). Thanks to Tom Ainsworth and Andy Guttridge for debugging support, mentors Naoise Gaffney and Antonio Rodriguez, and the Code Institute tutors and Student Care Team.

The original acknowledgements also recognise W3Schools, Stack Overflow, Coolors and Code Institute's [README template](https://github.com/Code-Institute-Solutions/readme-template). Detailed feature, library and media notes remain in the project record below.

Design decisions, original feature notes, historical testing evidence and detailed acknowledgements remain available in the preserved project record:

- [README.md · original project record](https://github.com/SamOBrienOlinger/spoodle-space-pp5/blob/e79c23261b4f05bacd4ab5c0da8de6b6839c956f/README.md)

Learning resources and starter material: [Code Institute](https://codeinstitute.net/).

No repository-level licence file is present in this snapshot. This README does not grant additional reuse permissions. Check with the relevant rights holders before reusing code, written content or assets.

## Support

Repository maintained in [Sam O’Brien-Olinger’s GitHub account](https://github.com/SamOBrienOlinger). For a problem or suggested improvement, [open an issue](https://github.com/SamOBrienOlinger/spoodle-space-pp5/issues) with the affected page or command, steps to reproduce, and expected behaviour.

[Back to top](#spoodlespace--frontend)

### Custom-domain preview

The intended canonical UI-preview address is `https://spoodlespace.socialfabricsoftware.com/`. The Pages workflow derives the deployment prefix from GitHub Pages metadata, so the existing project path remains usable before the switch. Pull requests build and validate the root-path preview without deploying. The static preview remains API-disabled; a custom domain does not turn it into the full application.
