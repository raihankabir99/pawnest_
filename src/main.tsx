import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { LocaleProvider } from './context/LocaleContext';
import { StoreProvider } from './context/StoreContext';
import { ReviewsProvider } from './context/ReviewsContext';
import './fonts.css';
import './index.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <LocaleProvider>
        <StoreProvider>
          <ReviewsProvider>
            <App />
          </ReviewsProvider>
        </StoreProvider>
      </LocaleProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
