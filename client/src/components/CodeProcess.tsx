import * as d3 from "d3";
import { IDataFrame } from "data-forge";
import { useEffect, useRef, useState } from "react";
import { svgAsPngUri } from 'save-svg-as-png';

import "../css/codeProcess.css"

/** One inserted character: the event that inserted it, and the one that deleted it (-1 while it survives). */
class Change {
    public prev: Change | null = null;
    public next: Change | null = null;
    public end: number = -1;

    constructor(public s: string, public start: number) {}
}

/**
 * The code process chart: every character ever typed, in document order (x), against the span of events it
 * existed for (y). Rendered once per task with d3, then swapped for a PNG of itself so playback stays fast.
 */
class Chart {
    // The characters currently in the file, in order; `head` links every character ever inserted.
    private arr: Change[] = [];
    private head: Change | null = null;
    private end: number = -1;
    newRow(row: any, i: number) {
        this.end = i;
        let j = +row.SourceLocation;
        j = j < this.arr.length ? j : this.arr.length;
        // delete
        if (row.DeleteText && row.DeleteText.length > 0) {
          for (let k = 0; k < row.DeleteText.length; ++k) {
            this.arr[j+k].end = i;
          }
          this.arr = this.arr.slice(0,j).concat(this.arr.slice(j+row.DeleteText.length));
        }
        // insert
        if (row.InsertText && row.InsertText.length > 0) {
            for (let k = 0; k < row.InsertText.length; ++k) {
                let c = new Change(row.InsertText[k], i);
                if (!this.head) {
                    this.arr = [c];
                    this.head = c;
                } else if (this.arr.length == 0) {
                    // All characters in the file were deleted
                    let last = this.head;
                    while (last.next != null) last = last.next;
                    last.next = c;
                    c.prev = last;
                    this.arr.push(c);
                } else if (j+k == this.arr.length) {
                    let last = this.arr[this.arr.length-1];
                    last.next = c;
                    c.prev = last;
                    this.arr.push(c);
                } else {
                    let prev = this.arr[j+k].prev;
                    let next = this.arr[j+k];
                    if (prev && next) {
                        // In the middle
                        if (prev.next != next) {
                        console.error('prev.next != next');
                        }
                        prev.next = c;
                        c.next = next;
                        c.prev = prev;
                        next.prev = c;
                    } else if (prev) {
                        // At the end
                        prev.next = c;
                        c.prev = prev;
                    } else if (next) {
                        // At the beginning
                        c.next = next;
                        next.prev = c;
                    }
                    this.arr = this.arr.slice(0,j+k).concat([c]).concat(this.arr.slice(j+k));
                }
            }  
        }   
    }

    create(df: IDataFrame, onSaved: (saved: boolean) => void) {
        for (let i = 0; i < df.count(); ++i) {
            let row = df.at(i);
            this.newRow(row, i);
        }
          
        const allData: Change[] = [];
        for (let c = this.head; c != null; c = c.next) {
            if (c.end == -1) c.end = this.end;
            allData.push(c);
        }
        const n = allData.length;
        const { width: chartWidth, height: chartHeight } = chartSize();
        const width = chartWidth/n;
        const f = this.scale();

        d3.select('#codeprocchartgroup')
            .attr("transform", `translate(0 ${chartHeight}) scale(1 -1)`);

        // One bar per character, spanning the events it existed for, with red ticks where it was typed and deleted.
        const bars = (group: string) => d3.select(group).selectAll<SVGRectElement, Change>('rect').data(allData).join('rect')
            .attr('x', (_d, i) => i*width)
            .attr('width', width);
        bars('#bars')
            .attr('y', d => (this.end-d.end)*f)
            .attr('height', d => (d.end-d.start)*f);
        bars('#barsstart')
            .attr('y', d => (this.end-d.start)*f)
            .style('stroke', 'red')
            .style('stroke-width', '0.5')
            .attr('height', 0.5);
        bars('#barsend')
            .attr('y', d => (this.end-d.end)*f)
            .style('stroke', 'red')
            .style('stroke-width', '0.5')
            .attr('height', 0.5);

        // Whether each state compiled, as a strip down the left edge.
        if (df.at(0)['X-Compilable']) {
            const colour = (row: any) => row['X-Compilable']==1 ? 'lightgreen' : 'red';
            d3.select('#compilable').selectAll('rect').data(df.toArray()).join('rect')
                .attr('x', 0)
                .attr('width', 0.5)
                .attr('y', (_d, i) => (this.end-i)*f)
                .attr('height', 0.5)
                .style('stroke', colour)
                .style('fill', colour)
                .style('stroke-width', '3.5');
        } else {
            console.log('Compilation information is not available');
        }

        // Swap the thousands of rects for a single image of them, so redrawing the playbar stays fast.
        svgAsPngUri(chartElement(), { excludeUnusedCss: true }).then(uri => {
            for (const group of ['#bars', '#barsstart', '#barsend', '#compilable']) d3.select(group).selectAll('*').remove();
            const { width, height } = chartSize();
            d3.select('#codeprocimage')
                .selectAll('image')
                .data([uri])
                .enter()
                .append("svg:image")
                .attr("transform", `translate(0 ${height}) scale(1 -1)`)
                .attr('x', 0)
                .attr('y', 0)
                .attr('width', width)
                .attr('height', height)
                .attr("xlink:href", uri);
        });
        onSaved(true);
    }

    /** Pixels per event on the y axis. */
    private scale() {
        return chartSize().height / (this.end == 0 ? 1 : this.end);
    }

    updatePlaybar(value: number) {
        const f = this.scale();
        d3.select('#playbarg').selectAll('rect').data([value]).join('rect')
            .attr('id', 'playbar')
            .attr('x', 0)
            .attr('width', chartSize().width)
            .attr('y', d => (this.end-d)*f)
            .attr('height', 1.5)
            .style('stroke', '#EDBB99')
            .style('fill', '#EDBB99');
    }
}

const chartElement = () => document.getElementById('chart')!;
const chartSize = () => ({ width: chartElement().clientWidth, height: chartElement().clientHeight });

export default function CodeProcess({selectionDf, playback}: {selectionDf: IDataFrame | undefined, playback: number}) {
    const [ saved, setSaved ] = useState(false)
    const chart = useRef<Chart | null>(null)

    useEffect(() => {
        if (selectionDf == null) return
        chart.current = new Chart();
        d3.select('#codeprocimage').selectAll('*').remove();
        if (selectionDf.count() > 0) {
            chart.current.create(selectionDf, setSaved);
        } else {
            d3.select('#bars').selectAll('*').remove();
            d3.select('#barsstart').selectAll('*').remove();
            d3.select('#barsend').selectAll('*').remove();
        }
    }, [selectionDf])

    useEffect(() => {
        if (chart.current != null && saved) {
            chart.current.updatePlaybar(playback);
        }
    }, [playback, saved])

    return (
        <div id="Charts">
          <svg id="chart">
            <g id="codeprocchartgroup">
              <g id="bars"></g>
              <g id="barsstart"></g>
              <g id="barsend"></g>
              <g id="compilable"></g>
              <g id="codeprocimage"></g>
              <g id="playbarg"></g>
            </g>
          </svg>
        </div>
    )
}