import { useEffect } from 'react'
import { getDatabase, onValue, ref } from 'firebase/database'
import { useAtom } from 'jotai'
import {
  todaysRealtimeRoundAtom,
  requestListAtom,
  firestoreRecordAtom,
  statusBoardStatAtom,
  totalWeeklyTeamDataAtom,
  weeklyTeamLoadFailedAtom,
  existingMembersAtom,
  timeAtom,
} from '@/store/atoms'
import { collection, doc, getDocFromServer, onSnapshot } from 'firebase/firestore'
import { db as firestoreDb } from '../../firebase.js'
import { analyzeForStatusBoard } from '../apis/analyzeData.js'
import { getAnalysisCachePeriod } from '../apis/analysisDataCache.js'
import { subscribeAnalysisYearRecords } from '../apis/analysisYearRecords.js'
import { getRecordAvailability } from '../apis/recordAvailability.js'
import { createCurrentTimeState } from '../apis/currentTimeState.js'

const WEEKLY_TEAM_RETRY_MS = 10_000

export default function useUpdateRecords(yearParameter, setRecordRoomLoadingFlag) {
  const [, setTodaysRealtimeRound] = useAtom(todaysRealtimeRoundAtom)
  const [, setRequestList] = useAtom(requestListAtom)
  const [firestoreRecord, setFirestoreRecord] = useAtom(firestoreRecordAtom)
  const [, setStatusBoardStat] = useAtom(statusBoardStatAtom)
  const [weeklyTeams, setWeeklyTeamData] = useAtom(
    totalWeeklyTeamDataAtom,
  )
  const [, setWeeklyTeamLoadFailed] = useAtom(weeklyTeamLoadFailedAtom)
  const [existingMembers] = useAtom(existingMembersAtom)
  const [time] = useAtom(timeAtom)

  const { thisYear, thisMonth, currentTime } = time
  const { pollingTeamId } = getRecordAvailability(time, weeklyTeams)
  const cacheDayKey = getAnalysisCachePeriod(currentTime).dayKey
  const selectedYear = String(yearParameter || thisYear)
  const currentYearRecords = firestoreRecord?.[thisYear]
  const previousYear = String(Number(thisYear) - 1)
  const previousYearRecords = firestoreRecord?.[previousYear]
  // 1) RTDB subscribe: 구독만 담당
  useEffect(() => {
    const rtdb = getDatabase()
    const [year, month, day] = cacheDayKey.split('-').map(Number)
    const targetDate = new Date(Date.UTC(year, month - 1, day))
    const weekday = targetDate.getUTCDay()
    if (weekday !== 0 && weekday !== 6) {
      targetDate.setUTCDate(targetDate.getUTCDate() - weekday)
    }
    const targetId = `${String(targetDate.getUTCMonth() + 1).padStart(2, '0')}${String(targetDate.getUTCDate()).padStart(2, '0')}`
    const targetYear = String(targetDate.getUTCFullYear())
    const unsubscribeRounds = onValue(
      ref(rtdb, `${targetYear}/${targetId}_rounds`),
      (snapshot) => {
        setTodaysRealtimeRound(snapshot.val() || {})
      },
    )
    const unsubscribeRequests = onValue(
      ref(rtdb, `${targetYear}/${targetId}_request`),
      (snapshot) => {
        setRequestList(snapshot.val() || {})
      },
    )

    return () => {
      unsubscribeRounds()
      unsubscribeRequests()
    }
  }, [cacheDayKey, setTodaysRealtimeRound, setRequestList])

  // 2) Firestore year fetch: year별 데이터만 담당

  useEffect(() => {
    setRecordRoomLoadingFlag(true)
    const years = [...new Set([String(thisYear), selectedYear, ...(thisMonth === 1 ? [previousYear] : [])])]
    const unsubscribers = years.map((year) => subscribeAnalysisYearRecords(year, (fetched) => {
      setFirestoreRecord((previous) => ({ ...previous, [year]: fetched }))
      if (year === selectedYear) setRecordRoomLoadingFlag(false)
    }, (error) => {
      console.error(error)
      if (year === selectedYear) setRecordRoomLoadingFlag(false)
    }))
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [
    thisYear,
    thisMonth,
    previousYear,
    selectedYear,
    cacheDayKey,
    setFirestoreRecord,
    setRecordRoomLoadingFlag
  ])

  // 3) StatusBoard 분석: Firestore 데이터가 갱신될 때마다 재계산
  useEffect(() => {
    if (existingMembers.length === 0) return

    if (!currentYearRecords) return
    const lastDecember = thisMonth === 1
      ? (previousYearRecords || []).filter((record) => record.id.slice(0, 2) === '12')
      : []
    const recentAttendanceRecords = [...currentYearRecords, ...lastDecember]
    let analyzed = analyzeForStatusBoard(currentYearRecords, existingMembers, undefined, thisYear, recentAttendanceRecords)
    if (thisMonth === 1 && analyzed.active.totalData.size === 0 && previousYearRecords) {
      analyzed = analyzeForStatusBoard(previousYearRecords, existingMembers, 4, previousYear, recentAttendanceRecords)
    }
    setStatusBoardStat(analyzed)
  }, [
    currentYearRecords,
    previousYearRecords,
    previousYear,
    thisYear,
    thisMonth,
    cacheDayKey,
    existingMembers,
    setStatusBoardStat,
  ])

  // 4) weeklyTeam: 1회 fetch
  useEffect(() => {
    // 1. onSnapshot을 사용하여 실시간 리스너 설정
    const unsubscribe = onSnapshot(
        collection(firestoreDb, 'weeklyTeam'),
        (snapshot) => {
          const fetchedWeeklyTeamData = snapshot.docs.map((doc) => ({
            id: doc.id,
            data: doc.data(),
          }))

          // 데이터가 변경될 때마다 state 업데이트
          setWeeklyTeamData(fetchedWeeklyTeamData)
          setWeeklyTeamLoadFailed(false)
        },
        (error) => {
          setWeeklyTeamLoadFailed(true)
          console.error('실시간 데이터를 가져오는 중 에러 발생:', error)
        }
    )

    // 2. 컴포넌트가 언마운트될 때 리스너 해제 (메모리 누수 방지)
    return () => unsubscribe()
  }, [setWeeklyTeamData, setWeeklyTeamLoadFailed])

  useEffect(() => {
    if (!pollingTeamId) return undefined

    const teamRef = doc(firestoreDb, 'weeklyTeam', pollingTeamId)
    let cancelled = false
    let timer
    const shouldRetry = () => !cancelled &&
      getRecordAvailability(createCurrentTimeState()).pollingTeamId === pollingTeamId

    const retry = async () => {
      if (!shouldRetry()) return
      try {
        const snapshot = await getDocFromServer(teamRef)
        if (!shouldRetry()) return

        setWeeklyTeamLoadFailed(false)
        if (snapshot.exists()) {
          const team = { id: snapshot.id, data: snapshot.data() }
          setWeeklyTeamData((previous) => {
            if (previous?.some(({ id }) => id === team.id)) return previous
            return [...(previous ?? []), team].sort((a, b) => a.id.localeCompare(b.id))
          })
          return
        }
      } catch {
        if (!shouldRetry()) return
        setWeeklyTeamLoadFailed(true)
      }
      timer = window.setTimeout(retry, WEEKLY_TEAM_RETRY_MS)
    }

    timer = window.setTimeout(retry, WEEKLY_TEAM_RETRY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [pollingTeamId, setWeeklyTeamData, setWeeklyTeamLoadFailed])
}
