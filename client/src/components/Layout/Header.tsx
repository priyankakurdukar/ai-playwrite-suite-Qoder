import { useWebSocket } from '../../hooks/useWebSocket';
import { Wifi, WifiOff, Bell } from 'lucide-react';

export default function Header() {
  const { connected } = useWebSocket();

  return (
    <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
      <div>
        <h2 className="text-lg font-semibold text-gray-800">
          AI-Driven Playwright Testing Suite
        </h2>
        <p className="text-sm text-gray-500">
          Financial Trading Application Testing with Glue42 Integration
        </p>
      </div>

      <div className="flex items-center gap-4">
        <button className="p-2 text-gray-500 hover:text-gray-700 relative">
          <Bell className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm">
          {connected ? (
            <>
              <Wifi className="w-4 h-4 text-green-500" />
              <span className="text-green-600">Connected</span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-red-500" />
              <span className="text-red-600">Disconnected</span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
