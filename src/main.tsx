import { render } from 'preact';
import { App } from './app/App';
import { initTelegram } from './platform/telegram';
import './styles/global.css';

initTelegram();

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app mount node');

render(<App />, root);
