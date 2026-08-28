"use client";

import React, { useState, useEffect } from 'react';
import CalendarHeatmap from 'react-calendar-heatmap';
import 'react-calendar-heatmap/dist/styles.css';
import { subDays, format, addDays } from 'date-fns';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';

interface HeatmapProps {
  data?: { date: string; count: number }[];
}

export default function XGridHeatmap({ data = [] }: HeatmapProps) {
  const [mounted, setMounted] = useState(false);
  const [displayData, setDisplayData] = useState<{ date: string; count: number }[]>([]);

  useEffect(() => {
    if (data.length > 0) {
      // Use real data if provided
      setDisplayData(data);
    } else {
      // Otherwise generate mock data to make the dashboard look alive
      const today = new Date();
      const startDate = subDays(today, 365);
      
      const mockData = Array.from({ length: 365 }).map((_, i) => {
        const date = addDays(startDate, i);
        const isMissing = Math.random() > 0.4;
        const count = isMissing ? 0 : Math.floor(Math.random() * 5) + 1;
        return {
          date: format(date, 'yyyy-MM-dd'),
          count: count
        };
      });
      setDisplayData(mockData);
    }
    setMounted(true);
  }, [data]);

  if (!mounted) {
    return <div className="h-[150px] sm:h-[180px] w-full animate-pulse bg-[#000000] border border-[#2f3336] rounded-xl"></div>;
  }

  const today = new Date();
  const startDate = subDays(today, 365);

  return (
    <div className="relative w-full bg-[#000000] rounded-xl border border-[#2f3336]">
      {/* Scrollable container for the heatmap */}
      <div className="w-full overflow-x-auto p-4 sm:p-6 no-scrollbar" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
        <div className="min-w-[700px] sm:min-w-[800px] pr-2">
          <CalendarHeatmap
            startDate={startDate}
            endDate={today}
            values={displayData}
            classForValue={(value) => {
              if (!value || value.count === 0) {
                return 'color-empty';
              }
              return `color-scale-${Math.min(value.count, 4)}`;
            }}
            tooltipDataAttrs={(value: any) => {
              if (!value || !value.date) {
                return {
                  'data-tooltip-id': 'heatmap-tooltip',
                  'data-tooltip-content': '0 posts'
                };
              }
              const dateObj = new Date(value.date);
              const formattedDate = format(dateObj, 'MMM d, yyyy');
              return {
                'data-tooltip-id': 'heatmap-tooltip',
                'data-tooltip-content': `${value.count} post${value.count === 1 ? '' : 's'} on ${formattedDate}`
              };
            }}
            showWeekdayLabels={true}
          />
        </div>
      </div>
      
      <Tooltip 
        id="heatmap-tooltip" 
        style={{ 
          backgroundColor: '#2f3336', 
          color: '#e7e9ea', 
          borderRadius: '8px', 
          fontSize: '12px',
          padding: '6px 10px',
          fontWeight: 500,
          zIndex: 100
        }} 
      />
      
      {/* Mobile-only scroll hint fade */}
      <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#000000] to-transparent pointer-events-none md:hidden rounded-r-xl"></div>
      <style dangerouslySetInnerHTML={{__html: `
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}} />
    </div>
  );
}
