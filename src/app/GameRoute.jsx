// Pore Perfect as a route of the hub (/pore-perfect). Everything 3D lives behind this file,
// so the hub page never loads it.
// Style order matters: shared styles first, then App.jsx brings in the screen styles on top.
import '../styles/variables.css';
import '../styles/global.css';
import App from './App.jsx';

export default App;
