import './App.css';

function App() {
  return (
    <div className="App">
      <header className="App-header">
        <h1>Bengaluru City Video</h1>
        <video
          width="800"
          height="450"
          controls
          autoPlay
          muted
        >
          <source 
            src="https://opex.cdn.web.vanguard.com/Bangalore/2K/Bengaluru City Intro(1).mp4" 
            type="video/mp4" 
          />
          Your browser does not support the video tag.
        </video>
      </header>
    </div>
  );
}

export default App;
