# Seed Vault - Midjourney v6 SREF Catalogue

This branch holds the source of the original [Midjourney v6 catalogue](https://alexkorol.github.io/seedvault/). The current [V9 catalogue](https://alexkorol.github.io/seedvault/v2/) lives on the `gh-pages` branch.

This project is a React application that serves as a catalogue for Midjourney v6 SREF seeds/codes, referred to as a "Seed Vault". It includes a dark/light mode switch and sample cards for SREFs.

## Features

- **Dark/Light Mode Switch**: Toggle between dark and light themes for the application.
- **SREF Cards**: Display sample SREFs with images, descriptions and tags.
- **Interactive Elements**:
  - Clicking on a card copies its SREF parameter (`--sref <number>`) to the clipboard.
  - Clicking on a tag shows only the cards with that tag.

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

1. Clone the repository:
   ```sh
   git clone -b main https://github.com/alexkorol/seedvault.git
   ```
2. Navigate to the project directory:
   ```sh
   cd seedvault
   ```
3. Install dependencies:
   ```sh
   npm install
   ```
4. Start the development server:
   ```sh
   npm start
   ```

### Usage

- **Dark/Light Mode Switch**: Click the theme toggle button to switch between dark and light modes.
- **Interacting with SREF Cards**:
  - Click on a card to copy its SREF parameter to the clipboard.
  - Click a tag to filter the cards; close the tag bubble to show them all again.

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Utility Scripts

This project includes utility scripts to assist with organizing and processing SREF images:

- **makefolder.py**: This script creates folders based on a list of SREF numbers provided in a text file. Each line in the text file corresponds to a folder name. The script will create these folders in the specified directory if they do not already exist.

- **makegrid.py**: This script creates a 2x2 grid of images from a specified folder. It sorts the images based on predefined keys and then arranges them into a single image of size 1024x1024 pixels. The resulting image is saved both as a PNG and a JPEG with a quality level of 70.

### Usage

To use these scripts, ensure you have Python installed along with the necessary libraries (e.g., `Pillow` for `makegrid.py`). Run the scripts from the command line by navigating to the directory containing the scripts and executing them with Python.

Example for `makefolder.py`:
```sh
python scripts/makefolder.py
```

Example for `makegrid.py`:
```sh
python scripts/makegrid.py
```

Make sure to configure the paths within the scripts according to your file system setup before running them.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)
