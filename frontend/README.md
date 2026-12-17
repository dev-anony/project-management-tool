# Repository framework


In this project, for frontend we used vite build tool for using react.js and its tools.

```bash
   npm create vite@latest .
```

# Laneform project workspace

Run `npm install` and `npm run dev` from this directory. Start the backend and MongoDB separately. Use [.env.example](.env.example) as the template for `.env` to change the dev server host, port, or API proxy target. For a deployed build, production browser requests use same-origin `/api`, so no frontend API hostname is required. See the [deployment guide](../README.md#deploy-on-one-https-origin).

Users can create accounts from the sign-in page and start their own projects. Viewing an existing board requires membership. See the [root README](../README.md#set-up-access) for signup email configuration and role details. MongoDB is the source of truth; project data is not cached in browser storage.

## React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.


## Setting up repo and running the application


- Clone the Project management repo from github: https://github.com/dev-anony/project-management-tool on your local workspace.


- After cloning run the below command to install node pacakge dependency that is needed for this project

```bash
   npm install 
```

- Run and test your repo of if it is working properly in web browser with help

```bash
   npm run dev
```

- build command to rebuild whole repo

```bash
   npm run build
``` 

```Utilities and modification
   use @import tailwindcss to import tailwindcss features in your functionality
``` 


