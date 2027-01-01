import React,{lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './styles.css';
const Auth=lazy(()=>import('./auth/Auth'));
const Admin=lazy(()=>import('./admin/Admin'));
import './admin/admin.css';
import './admin/platform.css';
import './public/launcher.css';
import './tools/shared/tool-controls.css';
import './components/lunar-controls.css';
import './platform/motion/interactions.css';
import {installInteractionMotion} from './platform/motion/interactions';
installInteractionMotion();
const isAdmin=/^\/atmin112\/?$/.test(location.pathname);
createRoot(document.getElementById('root')!).render(<React.StrictMode>{isAdmin?<Suspense fallback={<p>Memuat...</p>}><Admin/></Suspense>:location.pathname==='/login'||location.hash==='#/login'?<Suspense fallback={<p>Memuat...</p>}><Auth/></Suspense>:<App/>}</React.StrictMode>);

window.addEventListener('hashchange',()=>{if(location.hash==='#/login')location.href='/login'});
