import Swal from 'sweetalert2'
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../../../../firebase.js'
import getTimes from '../../../hooks/getTimes.js'
import getMembers from '@/hooks/getMembers.js'
import getRecords from '@/hooks/getRecords.js'
import { createCurrentTimeState } from '@/apis/currentTimeState.js'
import { collection, getDocs } from 'firebase/firestore'

// import Separator from '../../atoms/Separator.jsx'
// import TestingMark from '../../atoms/Text/TestingMark.jsx'
import TapTitleText from '@/components/atoms/Text/TapTitleText.jsx'
// import ThisWeekVoteStatisticsBox from '@/components/organisms/ThisWeekVoteStatisticsBox.jsx'

import left from '@/assets/left.png'
import right from '@/assets/right.png'
import teamOneIcon from '@/assets/team-ball-1.png'
import teamTwoIcon from '@/assets/team-ball-2.png'
import teamThreeIcon from '@/assets/team-ball-3.png'
import PlusIcon from '@/assets/lucide/plus.svg?react'
import PencilIcon from '@/assets/lucide/pencil.svg?react'
import CheckIcon from '@/assets/lucide/check.svg?react'

const teamIcons = { 1: teamOneIcon, 2: teamTwoIcon, 3: teamThreeIcon }
const teamJerseys = {
  1: 'bg-[url("@/assets/team-jersey-1.png")] dark:bg-[url("@/assets/team-jersey-1-dark.png")]',
  2: 'bg-[url("@/assets/team-jersey-2.png")] dark:bg-[url("@/assets/team-jersey-2-dark.png")]',
  3: 'bg-[url("@/assets/team-jersey-3.png")] dark:bg-[url("@/assets/team-jersey-3-dark.png")]',
}

const teamActionClass = 'inline-flex h-11 items-center justify-center gap-2 rounded-lg border-0 px-4 font-dnf-forged text-sm !outline-none focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-2 focus-visible:!outline-blue-600 dark:focus-visible:!outline-blue-300'
const primaryTeamActionClass = `${teamActionClass} bg-gray-700 dark:bg-white text-white dark:text-black hover:bg-blue-800`
const secondaryTeamActionClass = `${teamActionClass} bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700`
const playerInputClass = 'h-11 w-full min-w-0 appearance-none rounded-lg border border-[#dbe3ed] bg-white px-1.5 py-0 text-center [font-family:inherit] text-base font-normal leading-normal text-slate-700 outline-none transition-[border-color,box-shadow] duration-[160ms] ease-[ease] placeholder:text-[13px] placeholder:text-slate-500 placeholder:opacity-75 focus:border-blue-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] dark:border-slate-700 dark:bg-[#101827] dark:text-slate-200 dark:placeholder:text-slate-400 dark:focus:border-blue-300 dark:focus:shadow-[0_0_0_3px_rgba(147,197,253,0.12)] motion-reduce:transition-none'
const weekNavigationClass = 'h-[25px] w-[25px] shrink-0 cursor-pointer rounded-none border-0 bg-transparent p-0 !outline-none focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-2 focus-visible:!outline-blue-600 dark:focus-visible:!outline-blue-300 [@media(max-width:812px)]:h-[15px] [@media(max-width:812px)]:w-[15px]'

const teamNumbers = [1, 2, 3]
const makeTeamInputs = (data) => teamNumbers.map((team) =>
  data?.[team]?.length ? [...data[team]] : Array(6).fill(''),
)

const getTeamDeadline = (id) => {
  if (!id) return null
  return new Date(2000 + Number(id.slice(0, 2)), Number(id.slice(2, 4)) - 1, Number(id.slice(4, 6)), 10)
}

const canCreateWeeklyTeam = (currentTime, deadline) =>
  [3, 4, 5, 6].includes(currentTime.getDay()) && (!deadline || deadline <= currentTime)

const isBlankWeeklyTeam = (team) => team && team.data.isOffDay !== true &&
  teamNumbers.every((number) => {
    const players = team.data[number]
    return Array.isArray(players) && players.every((player) => typeof player === 'string' && !player.trim())
  })

function WeeklyTeam(props) {
  const { time: { currentTime, thisYear, today } } = getTimes()
  const { totalWeeklyTeamData} = getRecords()
  // const { thisYear } = getTimes
  const { setRegisteredTeam } = props
  const [weeklyTeamData, setWeeklyTeamData] = useState([])
  const [page, setPage] = useState(null)
  const [editingTeamId, setEditingTeamId] = useState(null)
  const editMode = editingTeamId !== null
  const [createPhase, setCreatePhase] = useState('idle')
  const createPhaseRef = useRef('idle')
  const pendingTeamRef = useRef(null)
  const firstPlayerInputRef = useRef(null)
  const focusNewTeamRef = useRef(false)
  const [inputTeamData, setInputTeamData] = useState(makeTeamInputs)
  const [balancer, setBalancer] = useState('')
  const { membersNickName } = getMembers()
  const selectedWeeklyTeam = weeklyTeamData[page]
  const latestWeeklyTeam = weeklyTeamData[weeklyTeamData.length - 1]
  const isOffDay = (totalWeeklyTeamData?.find((team) => team.id === selectedWeeklyTeam?.id)
    ?? selectedWeeklyTeam)?.data?.isOffDay === true
  const latestTeamIsOffDay = (totalWeeklyTeamData?.find((team) => team.id === latestWeeklyTeam?.id)
    ?? latestWeeklyTeam)?.data?.isOffDay === true

  const tapContainerStyle = 'relative w-full h-[80vh]'
  const dayTitleContainerStyle = 'flex gap-5 justify-center items-center'
  const kakaoButtonDivStyle =
    'flex gap-[5px] items-center justify-center cursor-pointer'
  const kakaoButtonStyle = 'bg-kakao bg-[length:100%_100%] w-[40px] h-[40px]'

  const currentDay = currentTime.getDay()
  const currentTeamId = `${thisYear.slice(-2)}${today}`
  const todayTeam = currentDay === 0 ? weeklyTeamData.find((team) => team.id === currentTeamId) : undefined
  const teamDeadline = getTeamDeadline(latestWeeklyTeam?.id)
  const canCreate = canCreateWeeklyTeam(currentTime, teamDeadline)
  const activeBorder = Boolean(teamDeadline && teamDeadline > currentTime)

  const finishCreateTransition = useCallback((expectedPhase, skipAnimation = false) => {
    if (createPhaseRef.current !== expectedPhase) return
    if (expectedPhase === 'leaving') {
      const pending = pendingTeamRef.current
      if (!pending) return
      pendingTeamRef.current = null
      setWeeklyTeamData([...pending.records, pending.team])
      setPage(pending.records.length)
      setInputTeamData(makeTeamInputs())
      setEditingTeamId(pending.team.id)
      focusNewTeamRef.current = true
      createPhaseRef.current = skipAnimation ? 'idle' : 'entering'
      setCreatePhase(createPhaseRef.current)
    } else if (expectedPhase === 'entering') {
      createPhaseRef.current = 'idle'
      setCreatePhase('idle')
    }
  }, [])

  useEffect(() => {
    if (createPhase === 'idle') return undefined
    const timer = window.setTimeout(() => finishCreateTransition(createPhase), createPhase === 'leaving' ? 220 : 260)
    return () => window.clearTimeout(timer)
  }, [createPhase, finishCreateTransition])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const stopAnimation = () => {
      if (preference.matches) finishCreateTransition(createPhaseRef.current, true)
    }
    preference.addEventListener('change', stopAnimation)
    return () => preference.removeEventListener('change', stopAnimation)
  }, [finishCreateTransition])

  useEffect(() => {
    if (!editMode || createPhase !== 'idle' || !focusNewTeamRef.current) return
    focusNewTeamRef.current = false
    firstPlayerInputRef.current?.focus({ preventScroll: true })
  }, [editMode, createPhase])

  const handleCreateAnimationEnd = (event) => {
    if (event.target !== event.currentTarget) return
    if ((createPhase === 'leaving' && event.animationName === 'weekly-team-leave') ||
      (createPhase === 'entering' && event.animationName === 'weekly-team-enter')) {
      finishCreateTransition(createPhase)
    }
  }
  const createAnimationClass = createPhase === 'leaving' ? 'motion-safe:animate-weekly-team-leave'
    : createPhase === 'entering' ? 'motion-safe:animate-weekly-team-enter' : ''

  useEffect(() => {
    if (editMode || createPhase === 'leaving' || !Array.isArray(totalWeeklyTeamData)) return
    setWeeklyTeamData(totalWeeklyTeamData)
    const lastPage = Math.max(0, totalWeeklyTeamData.length - 1)
    setPage((currentPage) => currentPage === null ? lastPage : Math.min(currentPage, lastPage))
  }, [totalWeeklyTeamData, editMode, createPhase])

  useEffect(() => {
    let active = true
    const fetchBalancer = async () => {
      try {
        const snapshot = await getDocs(collection(db, 'balancer'))
        if (active) setBalancer(snapshot.docs[0]?.data()?.name ?? '')
      } catch (error) {
        console.error('황밸 요정 정보를 가져오지 못했습니다:', error)
      }
    }
    fetchBalancer()
    return () => { active = false }
  }, [])

  useEffect(() => {
    const kakao = window.Kakao
    const apiKey = import.meta.env.VITE_KAKAO_API_KEY
    if (kakao && apiKey && !kakao.isInitialized()) {
      kakao.init(apiKey)
    }
  }, [])

  const shareKakao = () => {
    if (isOffDay || latestTeamIsOffDay) return
    if (window.Kakao?.isInitialized() && latestWeeklyTeam) {
      const thisWeekTeam = weeklyTeamData[weeklyTeamData.length - 1]
      const firstTeam = (thisWeekTeam.data[1] ?? []).join(' ')
      const secondTeam = (thisWeekTeam.data[2] ?? []).join(' ')
      const thirdTeam = (thisWeekTeam.data[3] ?? []).join(' ')
      const kakao = window.Kakao

      kakao.Share.sendCustom({
        templateId: 110111,
        templateArgs: {
          date:
            Number(thisWeekTeam.id.slice(2, 4)) +
            '월 ' +
            Number(weeklyTeamData[page]?.id.slice(4, 6)) +
            '일',
          firstTeam: firstTeam,
          secondTeam: secondTeam,
          thirdTeam: thirdTeam,
        },
      })
    }
  }

  useEffect(() => {
    if (isOffDay) setEditingTeamId(null)
  }, [isOffDay])

  const pageMoveHandler = (left) => {
    if (left && page > 0) {
      setPage(page - 1)
      return
    }
    if (!left && page < weeklyTeamData.length - 1) {
      setPage(page + 1)
    }
  }

  const teamMakerInputHandler = (event, teamIndex, playerIndex) => {
    const value = event.target.value.trim()
    setInputTeamData((teams) => teams.map((team, index) => index === teamIndex
      ? team.map((player, slot) => slot === playerIndex ? value : player)
      : team,
    ))
  }

  const createWeeklyTeamHandler = () => {
    if (createPhaseRef.current !== 'idle') return
    const { currentTime: clickTime } = createCurrentTimeState()
    if (!canCreate || !canCreateWeeklyTeam(clickTime, teamDeadline)) return

    const nextSunday = new Date(clickTime)
    nextSunday.setDate(clickTime.getDate() + 7 - clickTime.getDay())
    const { thisYear: teamYear, today: teamDate } = createCurrentTimeState(nextSunday)
    const newWeeklyTeam = { id: `${teamYear.slice(-2)}${teamDate}`, data: { 1: [], 2: [], 3: [] } }
    if (totalWeeklyTeamData.some((team) => team.id === newWeeklyTeam.id)) {
      Swal.fire({ icon: 'error', title: '이미 생성된 주차입니다.' })
      return
    }

    pendingTeamRef.current = { team: newWeeklyTeam, records: weeklyTeamData }
    createPhaseRef.current = 'leaving'
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finishCreateTransition('leaving', true)
    } else {
      setCreatePhase('leaving')
    }
  }

  const editWeeklyTeamHandler = (team) => {
    const teamPage = weeklyTeamData.findIndex((item) => item.id === team.id)
    if (teamPage === -1 || team.data.isOffDay === true) return
    setPage(teamPage)
    setInputTeamData(makeTeamInputs(team.data))
    setEditingTeamId(team.id)
  }

  const registerTeamHandler = () => {
    const draftTeam = weeklyTeamData.find((team) => team.id === editingTeamId)
    const teamToSave = totalWeeklyTeamData.find((team) => team.id === editingTeamId) ?? draftTeam
    if (!teamToSave || teamToSave.data.isOffDay === true) return
    const replacedTeamData = inputTeamData.map(team =>
        team.map(name => membersNickName[name]?.slice(1) ?? name)
    )
    const registeredTeam = {
      id: editingTeamId,
      data: {
        ...teamToSave.data,
        1: replacedTeamData[0],
        2: replacedTeamData[1],
        3: replacedTeamData[2],
      },
    }
    setRegisteredTeam(registeredTeam)
    setWeeklyTeamData(weeklyTeamData.map((team) => team.id === editingTeamId ? registeredTeam : team))
    setEditingTeamId(null)
  }

  const displayDateText = (value) => {
    if (value) {
      return (
        Number(value.slice(2, 4)) +
        '월 ' +
        Number(value.slice(4, 6)) +
        '일 Weekly Team'
      )
    }
  }

  if (!Array.isArray(totalWeeklyTeamData) || page === null) {
    return (
      <div className="flex w-full justify-center py-16 text-gray-500 dark:text-gray-400" role="status">
        주간 팀을 불러오는 중입니다
      </div>
    )
  }

  return (
    <div className={tapContainerStyle}>
      <div className={createPhase !== 'idle' ? 'overflow-hidden' : ''}>
        <div
          key={editMode ? 'editor' : 'roster'}
          className={`${createAnimationClass} ${createPhase !== 'idle' ? 'pointer-events-none' : ''}`}
          data-weekly-team-transition={createPhase}
          aria-busy={createPhase !== 'idle'}
          inert={createPhase !== 'idle' ? '' : undefined}
          onAnimationEnd={handleCreateAnimationEnd}
        >
          {/*{editMode && (*/}
          {/*  <div className="relative">*/}
          {/*<TestingMark locationStyle="absolute top-2 right-0 text-[30px]" />*/}
          {/*<ThisWeekVoteStatisticsBox*/}
          {/*  nextSunday={`${sundayMonth < 10 ? '0' + sundayMonth : sundayMonth}${sundayDate < 10 ? '0' + sundayDate : sundayDate}`}*/}
          {/*/>*/}
          {/*</div>*/}
          {/*)}*/}
          <div className={dayTitleContainerStyle}>
            {!editMode && (
              <button
                type="button"
                aria-label="이전 주 팀 보기"
                className={`${weekNavigationClass} ${page > 0 ? 'visible' : 'invisible'}`}
                onClick={() => pageMoveHandler(true)}
              >
                <img src={left} alt="" className="h-full w-full dark:invert" draggable={false} />
              </button>
            )}
            <TapTitleText active={page === weeklyTeamData.length - 1 && activeBorder} title={displayDateText(weeklyTeamData[page]?.id)} />
            {!editMode && (
              <button
                type="button"
                aria-label="다음 주 팀 보기"
                className={`${weekNavigationClass} ${page < weeklyTeamData.length - 1 ? 'visible' : 'invisible'}`}
                onClick={() => pageMoveHandler(false)}
              >
                <img src={right} alt="" className="h-full w-full dark:invert" draggable={false} />
              </button>
            )}
          </div>
          <div className="flex flex-col">
            {!editMode && (
              <div className="flex flex-col items-end mb-5">
                <hr className="w-full border-blue-700" />
              </div>
            )}
            {page === weeklyTeamData.length - 1 && <div className={`${editMode ? 'mb-1' : 'mb-4'}`}>이번 달 황밸 요정🧚 : {balancer}</div>}
            {!weeklyTeamData.length ? (
              <p role="status" className="py-8 text-gray-500 dark:text-gray-400">
                등록된 주간 팀이 없습니다.
              </p>
            ) : isOffDay ? (
              <p role="status" className="mb-5 flex min-h-32 items-center justify-center text-sm font-medium text-blue-700 dark:text-yellow-400">
                경기 없는 날🍃
              </p>
            ) : (
              <div className="w-full flex justify-center mb-5">
                <div
                  className={`relative flex w-full justify-center ${editMode ? 'max-w-[30rem]' : activeBorder ? 'max-w-[16rem]' : '-left-5 max-w-[16rem]'} ${!editMode && page === weeklyTeamData.length - 1 && activeBorder ? 'border-2 rounded-md border-[#bb2649] animate-pulse p-2' : ''}`}
                >
                  <div className={editMode ? 'w-full min-w-0' : 'flex w-full min-w-0 flex-col gap-3 p-1 rounded-md'}>
                    {!editMode ? (
                      teamNumbers.map((team, index) => (
                        <div key={index} className="flex w-full min-w-0 items-center gap-2">
                          <img src={teamIcons[team]} alt={`${team}팀`} className="h-8 w-8 shrink-0 self-center object-contain" />
                          <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
                            {weeklyTeamData[page]?.data[team]
                              ?.filter((player) => typeof player === 'string' && player.trim())
                              .map((player, idx) => (
                                <span key={idx} className="relative flex aspect-[3/2] min-w-0 items-center justify-center pt-2">
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none absolute inset-0 bg-contain bg-center bg-no-repeat opacity-60 ${teamJerseys[team]}`}
                                  />
                                  <span className="relative z-10 max-w-full font-dnf-forged break-words rounded-sm bg-white/10 px-0.5 text-center text-[clamp(11px,3.1vw,14px)] leading-tight text-slate-900 dark:text-white">
                                    {player}
                                  </span>
                                </span>
                              ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      // 팀 생성 모드
                      <div className="w-full text-left">
                        <div className="flex flex-col gap-[18px]">
                          {inputTeamData?.map((team, index) => (
                            <fieldset
                              key={index}
                              className="m-0 min-w-0 rounded-xl border border-[#dbe3ed] bg-slate-50 px-3 pb-[14px] pt-1 shadow-[0_2px_8px_rgba(15,23,42,0.03)] dark:border-slate-700 dark:bg-[#172235] [@media(min-width:640px)]:px-[14px]"
                            >
                              <legend className="px-1.5">
                                <img src={teamIcons[index + 1]} alt={`${index + 1}팀`} className="h-8 w-8 object-contain" />
                              </legend>
                              <div className="grid grid-cols-3 gap-2 [@media(min-width:640px)]:grid-cols-6">
                                {team.map((player, idx) => (
                                  <input
                                    key={idx}
                                    ref={index === 0 && idx === 0 ? firstPlayerInputRef : undefined}
                                    type="text"
                                    value={player}
                                    aria-label={`${index + 1}팀 ${idx + 1}번째 선수`}
                                    placeholder={`플레이어 ${idx + 1}`}
                                    autoComplete="off"
                                    spellCheck={false}
                                    className={playerInputClass}
                                    onChange={(event) => teamMakerInputHandler(event, index, idx)}
                                  />
                                ))}
                              </div>
                            </fieldset>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div className="w-full flex justify-center">
              {editMode ? (
                <button type="button" className={primaryTeamActionClass} onClick={registerTeamHandler}>
                  <CheckIcon className="h-4 w-4" aria-hidden="true" />
                  <span>등록하기</span>
                </button>
              ) : isBlankWeeklyTeam(todayTeam) ? (
                <button type="button" className={primaryTeamActionClass} onClick={() => editWeeklyTeamHandler(todayTeam)}>
                  <PencilIcon className="h-4 w-4" aria-hidden="true" />
                  <span>오늘 팀 명단 입력</span>
                </button>
              ) : canCreate ? (
                (!weeklyTeamData.length || page === weeklyTeamData.length - 1) && (
                  <button
                    type="button"
                    className={primaryTeamActionClass}
                    disabled={createPhase !== 'idle'}
                    onClick={createWeeklyTeamHandler}
                  >
                    <PlusIcon className="h-4 w-4" aria-hidden="true" />
                    <span>이번주 팀 생성하기</span>
                  </button>
                )
              ) : !activeBorder ? (
                currentDay !== 0 && (
                  <div className="flex flex-col mt-3">
                    <p className="mb-1 font-dnf-forged text-gray-400 drop-shadow-[2px_4px_7px_grey]">팀 생성하기</p>
                    <p className="font-dnf-forged text-xs">Open : 참여투표 종료 후</p>
                  </div>
                )
              ) : (
                !isOffDay &&
                !latestTeamIsOffDay &&
                [0, 4, 5, 6, 7].includes(currentDay) && (
                  <div className='flex justify-center items-center gap-4'>
                    <button type="button" className={secondaryTeamActionClass} onClick={() => editWeeklyTeamHandler(latestWeeklyTeam)}>
                      <PencilIcon className="h-4 w-4" aria-hidden="true" />
                      <span>수정</span>
                    </button>
                    <div className={kakaoButtonDivStyle} onClick={shareKakao}>
                      {/*<p>카톡에 공유하기</p>*/}
                      <button className={kakaoButtonStyle} />
                    </div>
                  </div>
                )
              )}
            </div>
            {/*{!editMode && (*/}
            {/*  <div className="relative">*/}
            {/*    <div className="mb-10" />*/}
            {/*    {page === weeklyTeamData.length - 1 && (*/}
            {/*      <Separator fullWidth={true} />*/}
            {/*    )}*/}
            {/*<TestingMark locationStyle="absolute top-14 right-0 text-[30px]" />*/}
            {/*<div className="mt-4">*/}
            {/*  {!editMode && page === weeklyTeamData.length - 1 && (*/}
            {/*    <ThisWeekVoteStatisticsBox*/}
            {/*      nextSunday={`${sundayMonth < 10 ? '0' + sundayMonth : sundayMonth}${sundayDate < 10 ? '0' + sundayDate : sundayDate}`}*/}
            {/*    />*/}
            {/*  )}*/}
            {/*</div>*/}
            {/*</div>*/}
            {/*)}*/}
          </div>
        </div>
      </div>
    </div>
  )
}

export default WeeklyTeam

