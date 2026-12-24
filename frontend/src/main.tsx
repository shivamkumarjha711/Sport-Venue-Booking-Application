import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import App from './App';
import { queryClient, store } from './api';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><Provider store={store}><QueryClientProvider client={queryClient}><BrowserRouter><App/></BrowserRouter></QueryClientProvider></Provider></StrictMode>,
);
