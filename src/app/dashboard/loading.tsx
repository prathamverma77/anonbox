import { Loader2 } from 'lucide-react';

export default function DashboardLoading() {
  return (
    <div className="flex-grow flex items-center justify-center p-10">
      <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
    </div>
  );
}
