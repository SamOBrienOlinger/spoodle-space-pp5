// Standalone Jest preserves the existing Jest component suite without CRA.
// This file is selected explicitly by the Vite candidate, not the legacy job.
module.exports = {
  testEnvironment:"jsdom",
  testEnvironmentOptions:{url:"http://localhost/"},
  roots:["<rootDir>/src"],
  testMatch:["**/*.test.js"],
  setupFilesAfterEnv:["<rootDir>/src/setupTests.js"],
  transform:{"^.+\\.jsx?$":["babel-jest",{
    babelrc:false,configFile:false,
    presets:[["@babel/preset-env",{targets:{node:"current"}}],["@babel/preset-react",{runtime:"automatic"}]]
  }]},
  moduleNameMapper:{
    "\\.module\\.css$":"<rootDir>/scripts/jest-style-mock.cjs",
    "\\.(css|scss|sass)$":"<rootDir>/scripts/jest-asset-mock.cjs",
    "\\.(jpg|jpeg|png|gif|webp|svg|ico|woff2?|ttf|jfif)$":"<rootDir>/scripts/jest-asset-mock.cjs"
  }
};
