# Round 7: Chan B1 (Bottom?) engine inside request.security, one call per symbol; raw records to Pine Logs.
import sys
FN = r'''
procPiv(array<int> dirs, array<float> prc, array<float> cns, int dr, float p, float cnb) =>
    bool b1 = false
    bool ll = false
    int n = dirs.size()
    if n > 0 and dirs.last() == dr
        if (dr == 1 and p > prc.last()) or (dr == -1 and p < prc.last())
            prc.set(n - 1, p)
            cns.set(n - 1, cnb)
    else
        if n >= 3 and dr == -1
            float fn = cns.get(n - 1) - cnb
            float fp = cns.get(n - 3) - cns.get(n - 2)
            if p < prc.get(n - 2)
                ll := true
                if fn < fp
                    b1 := true
        dirs.push(dr)
        prc.push(p)
        cns.push(cnb)
        if dirs.size() > 6
            dirs.shift()
            prc.shift()
            cns.shift()
    [b1, ll]

f() =>
    m = ta.ema(close, 12) - ta.ema(close, 26)
    hst = m - ta.ema(m, 9)
    cnS = ta.cum(math.min(hst, 0))
    rs = ta.rsi(close, 14)
    hi252 = ta.highest(close, 252)
    lo252 = ta.lowest(close, 252)
    pos52 = (close - lo252) / (hi252 - lo252)
    leftH = ta.highest(high, 5)[6]
    rightH = ta.highest(high, 5)
    leftL = ta.lowest(low, 5)[6]
    rightL = ta.lowest(low, 5)
    var dirs = array.new_int(0)
    var prc = array.new_float(0)
    var cns = array.new_float(0)
    var int nb = 0
    nb += 1
    bool ph = nb > 11 and high[5] > leftH and high[5] >= rightH
    bool pl = nb > 11 and low[5] < leftL and low[5] <= rightL
    int lastDir = dirs.size() > 0 ? dirs.last() : 0
    bool b1 = false
    bool ll = false
    if ph and pl and lastDir == 1
        [a1, a2] = procPiv(dirs, prc, cns, -1, low[5], cnS[5])
        b1 := a1
        ll := a2
        [x1, x2] = procPiv(dirs, prc, cns, 1, high[5], cnS[5])
    else
        if ph
            [y1, y2] = procPiv(dirs, prc, cns, 1, high[5], cnS[5])
        if pl
            [a1, a2] = procPiv(dirs, prc, cns, -1, low[5], cnS[5])
            b1 := a1
            ll := a2
    int code = (b1 ? 2 : 0) + (ll ? 1 : 0) + (pl ? 4 : 0)
    var array<float> A = array.new_float(28, 0.0)
    // per era e (0 = before 2000, 1 = 2000 on), offset 14*e: 0 n10,1 s10,2 n20,3 s20,4 n40,5 s40, 6 nPL,7-9 PL g10/g20/g40, 10 nLL, 11-13 LL g10/g20/g40
    var string rec = ""
    int e10 = time[10] >= timestamp("2000-01-01") ? 14 : 0
    int e20 = time[20] >= timestamp("2000-01-01") ? 14 : 0
    int e40 = time[40] >= timestamp("2000-01-01") ? 14 : 0
    if nb - 11 >= 251
        A.set(e10 + 0, A.get(e10 + 0) + 1)
        A.set(e10 + 1, A.get(e10 + 1) + close / open[9] - 1)
    if nb - 21 >= 251
        A.set(e20 + 2, A.get(e20 + 2) + 1)
        A.set(e20 + 3, A.get(e20 + 3) + close / open[19] - 1)
    if nb - 41 >= 251
        g10 = close[30] / open[39] - 1
        g20 = close[20] / open[39] - 1
        g40 = close / open[39] - 1
        A.set(e40 + 4, A.get(e40 + 4) + 1)
        A.set(e40 + 5, A.get(e40 + 5) + g40)
        int c40 = nz(code[40])
        if c40 >= 4
            A.set(e40 + 6, A.get(e40 + 6) + 1)
            A.set(e40 + 7, A.get(e40 + 7) + g10)
            A.set(e40 + 8, A.get(e40 + 8) + g20)
            A.set(e40 + 9, A.get(e40 + 9) + g40)
        if c40 % 2 == 1
            A.set(e40 + 10, A.get(e40 + 10) + 1)
            A.set(e40 + 11, A.get(e40 + 11) + g10)
            A.set(e40 + 12, A.get(e40 + 12) + g20)
            A.set(e40 + 13, A.get(e40 + 13) + g40)
        if c40 % 4 >= 2
            rec += ";" + str.tostring(math.floor(time[40] / 86400000)) + "," + str.tostring(pos52[40], "#.###") + "," + str.tostring(rs[45], "#.#") + "," + str.tostring(g10, "#.####") + "," + str.tostring(g20, "#.####") + "," + str.tostring(g40, "#.####")
    string out = ""
    if barstate.islast
        out := str.tostring(nb)
        for i = 0 to 27
            out += "," + str.tostring(A.get(i), "#.#####")
        out += rec
    out
'''
def pine(syms, batch):
    L = ['//@version=6', f'indicator("Chan screen {batch}", overlay=false, max_bars_back=600)']
    L += FN.strip('\n').split('\n')
    for j, s in enumerate(syms):
        L.append(f'r{j} = request.security(ticker.modify("{s}", adjustment = adjustment.dividends), "D", f(), ignore_invalid_symbol = true)')
    L.append('if barstate.islast')
    for j, s in enumerate(syms):
        L.append(f'    log.info("C|{s}|" + (na(r{j}) ? "NA" : r{j}))')
    L.append('plot(close)')
    return '\n'.join(L) + '\n'
if __name__ == '__main__':
    syms = sys.argv[2].split(','); code = pine(syms, sys.argv[1])
    open(f'/mnt/project-files/pine/chan/tv/batch_{sys.argv[1]}.pine', 'w').write(code); print(len(code))
