import unittest

from scl_scan import ScanModel


class MovingTarget(unittest.TestCase):
    def setUp(self):
        self.target = ScanModel('FB_FunFairTarget')
        self.scan(FirstScan=True, GameState=0, HighDifficulty=True,
                         ClosePosition_um=22000, OpenPosition_um=1000, FixedTarget_um=13000, BaseTolerance_um=1000)

    def scan(self, n=1, **values):
        self.target.v.update(values)
        for _ in range(n):
            self.target.run(self.target.code, 5)
        return self.target.v

    def test_reversed_endpoints_and_eased_motion(self):
        self.assertEqual(self.target.v['ActiveMode'], 1)
        frame = self.scan(FirstScan=False, GameState=50)
        self.assertEqual((frame['ActiveMode'], frame['Target_um']), (2, 22000))
        first_duration = frame['Duration_ms']
        self.assertTrue(2300 <= first_duration <= 5200)
        self.scan(2)
        quarter = self.scan(first_duration // 20)['Target_um']
        middle = self.scan(first_duration // 20)['Target_um']
        self.assertGreater(22000 - quarter, 0)
        self.assertLess(22000 - quarter, quarter - middle)
        while frame['TowardsOpen']:
            self.scan()
        self.assertEqual(frame['Target_um'], 1000)
        self.assertNotEqual(frame['Duration_ms'], first_duration)
        self.assertGreater(self.scan(150)['Target_um'], 1000)

    def test_pause_holds_target_and_defers_switch(self):
        original = self.scan(180, FirstScan=False, GameState=50)['Target_um']
        self.assertEqual(self.scan(GameState=55)['Target_um'], original)
        frame = self.scan(100, GameState=80, HighDifficulty=False)
        self.assertEqual((frame['ActiveMode'], frame['Target_um']), (2, original))
        self.assertEqual(self.scan(GameState=30, HighDifficulty=True)['Target_um'], original)
        self.assertLess(self.scan(120)['Target_um'], original)
        frame = self.scan(HighDifficulty=False)
        self.assertEqual(frame['ActiveMode'], 2)
        self.scan(GameState=80)
        frame = self.scan(GameState=30)
        self.assertEqual((frame['ActiveMode'], frame['Target_um']), (1, 13000))

    def test_bool_change_during_pause_applies_when_motion_resumes(self):
        self.scan(120, FirstScan=False, GameState=50)
        frame = self.scan(GameState=60, HighDifficulty=False)
        self.assertEqual(frame['ActiveMode'], 2)
        self.assertEqual(self.scan(GameState=80)['ActiveMode'], 2)
        frame = self.scan(GameState=30)
        self.assertEqual((frame['ActiveMode'], frame['Target_um']), (1, 13000))

    def test_three_levels_apply_at_round_boundary(self):
        for level, tolerance, min_leg, max_leg in (
            (1, 1000, 2300, 5200), (2, 800, 2300, 4500), (3, 600, 2000, 3800),
        ):
            with self.subTest(level=level):
                self.scan(GameState=80, FirstScan=False)
                frame = self.scan(GameState=30, DifficultyRequest=level)
                self.assertEqual(frame['ActiveDifficulty'], level)
                self.assertEqual(frame['ActiveMode'], 2)
                self.assertEqual(frame['ActiveTolerance_um'], tolerance)
                self.assertTrue(min_leg <= frame['Duration_ms'] <= max_leg)
                self.scan(GameState=50, DifficultyRequest=99, BaseTolerance_um=1100)
                self.assertEqual(frame['ActiveDifficulty'], level)
                self.assertEqual(frame['ActiveTolerance_um'], tolerance)
                self.scan(GameState=80, BaseTolerance_um=1000)
                self.assertEqual(frame['ActiveTolerance_um'], tolerance)
                self.scan(GameState=30)
                self.assertEqual(frame['ActiveDifficulty'], level)

    def test_reset_starts_challenge_without_initial_first_scan_pulse(self):
        # Same execution order as OB1: Target reads the previous Game state.
        self.target = ScanModel('FB_FunFairTarget')
        game = ScanModel('FB_StopGameV20')
        game.v.update(MotionPermit=True, DataValid=True, Ready=True, FieldbusControl=True,
                      ClosePosition_um=1000, OpenPosition_um=22000, Velocity_um_s=5000)
        self.target.v.update(ClosePosition_um=1000, OpenPosition_um=22000, FixedTarget_um=13000,
                             DifficultyRequest=3, BaseTolerance_um=1000)

        def cycle(reset=False):
            target = self.scan(GameState=game.v['State'])
            game.scan(ResetButton=reset, TargetPosition_um=target['Target_um'],
                      Tolerance_um=target['ActiveTolerance_um'])
            return target

        target = cycle()
        self.assertEqual((game.v['State'], game.v['FaultCode']), (10, 0))
        self.assertEqual((target['ActiveMode'], target['ActiveTolerance_um']), (1, 1000))
        cycle(reset=True)
        self.assertEqual(game.v['State'], 30)
        cycle()
        self.assertEqual((target['ActiveDifficulty'], target['ActiveTolerance_um']), (3, 600))
        for _ in range(12):
            cycle()
        self.assertTrue(game.v['MoveAbsolute'])
