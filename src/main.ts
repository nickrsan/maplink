import './styles.css';
import { mountMapLinkApp } from './ui/appView';

/**
 * Browser entrypoint for the MapLink web application.
 */
const appContainer = document.getElementById('app');

if (appContainer) {
  mountMapLinkApp({
    rootElement: appContainer
  });
}
